import amqp from "amqplib";
import { PrismaClient, AdmitCardStatus } from "../generated/prisma/index.js";
import { S3Client } from "@aws-sdk/client-s3";
import { QUEUES, assertJobQueue, putObject, prepareObjectStore } from "@parikshahub/shared";

const db = new PrismaClient();
const rabbitUrl = process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672";

const s3 = new S3Client({
  region: "us-east-1",
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "pariksha",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "parikshaminio",
  },
});

async function processJob(candidateId: string) {
  const existing = await db.admitCardArtifact.findUnique({ where: { applicantId: candidateId } });
  if (existing?.status === AdmitCardStatus.READY && !existing.invalid) return;

  await db.admitCardArtifact.upsert({
    where: { applicantId: candidateId },
    create: {
      applicantId: candidateId,
      version: 1,
      objectKey: "",
      status: AdmitCardStatus.GENERATING,
    },
    update: { status: AdmitCardStatus.GENERATING },
  });

  const version = (existing?.version ?? 0) + 1;
  const objectKey = `cards/${candidateId}/v${version}.pdf`;
  const pdf = Buffer.from(`ADMIT:${candidateId}:v${version}`, "utf8");

  await putObject(s3, {
    bucket: process.env.S3_BUCKET ?? "admit-cards",
    key: objectKey,
    body: pdf,
    contentType: "application/pdf",
  });

  await db.admitCardArtifact.update({
    where: { applicantId: candidateId },
    data: { version, objectKey, status: AdmitCardStatus.READY, invalid: false },
  });
  const delay = Number(process.env.ADMIT_SLEEP_MS ?? 0);
  if (delay > 0) await sleep(delay);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  await prepareObjectStore(s3);
  const conn = await amqp.connect(rabbitUrl);
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.admitCardsBulk);
  await assertJobQueue(ch, QUEUES.admitCardsUrgent);

  const handle = async (msg: amqp.Message) => {
    const body = JSON.parse(msg.content.toString()) as { candidateId: string };
    await processJob(body.candidateId);
    ch.ack(msg);
  };

  (async () => {
    for (;;) {
      const urgent = await ch.get(QUEUES.admitCardsUrgent, { noAck: false });
      if (urgent) {
        try {
          await handle(urgent);
        } catch (e) {
          console.error("urgent job failed", e);
          ch.nack(urgent, false, true);
        }
        continue;
      }
      const bulk = await ch.get(QUEUES.admitCardsBulk, { noAck: false });
      if (bulk) {
        try {
          await handle(bulk);
        } catch (e) {
          console.error("bulk job failed", e);
          ch.nack(bulk, false, true);
        }
        continue;
      }
      await sleep(25);
    }
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });

  console.log(`admit-cards worker ${process.env.WORKER_NAME ?? "default"} running`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});