import amqp from "amqplib";
import { QUEUES, assertJobQueue } from "@parikshahub/shared";

export async function enqueueResultNotifications(
  rabbitUrl: string,
  examId: string,
  applicantIds: string[]
) {
  const conn = await amqp.connect(rabbitUrl);
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.notifications);
  for (const applicantId of applicantIds) {
    ch.sendToQueue(
      QUEUES.notifications,
      Buffer.from(
        JSON.stringify({
          applicantId,
          examId,
          template: "result_published",
          phone: `9${applicantId.slice(-9)}`,
        })
      ),
      { persistent: true }
    );
  }
  await ch.close();
  await conn.close();
}