import amqp from "amqplib";
import { Redis } from "ioredis";
import { EventBroker, QUEUES, assertJobQueue } from "@parikshahub/shared";

const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const smsUrl = process.env.SMS_SIM_URL ?? "http://localhost:3102";
const waUrl = process.env.WHATSAPP_SIM_URL ?? "http://localhost:3103";
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");

type NotifyPayload = {
  applicantId: string;
  examId: string;
  channel?: string;
  template: string;
  phone?: string;
};

async function sendOnce(payload: NotifyPayload, channel: "sms" | "whatsapp") {
  const dedupeKey = `notif:${channel}:${payload.applicantId}:${payload.examId}:${payload.template}`;
  const locked = await redis.set(dedupeKey, "1", "EX", 86_400, "NX");
  if (locked !== "OK") return { skipped: true, channel };

  const messageId = `${payload.applicantId}-${payload.template}-${channel}`;
  const url = channel === "sms" ? `${smsUrl}/send` : `${waUrl}/send`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messageId, to: payload.phone ?? payload.applicantId }),
  });
  return { channel, ok: res.ok, status: res.status };
}

async function deliver(payload: NotifyPayload) {
  const sms = await sendOnce(payload, "sms");
  if (sms.ok) return sms;
  return sendOnce(payload, "whatsapp");
}

async function main() {
  await broker.connect();
  await broker.subscribe("notification.requested", async (env) => {
    const payload = env.payload as NotifyPayload;
    await deliver(payload);
  });

  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.notifications);
  await ch.consume(QUEUES.notifications, async (msg) => {
    if (!msg) return;
    try {
      const payload = JSON.parse(msg.content.toString()) as NotifyPayload;
      await deliver(payload);
      ch.ack(msg);
    } catch (e) {
      console.error("notify failed", e);
      ch.nack(msg, false, true);
    }
  });

  console.log("notifications worker running");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});