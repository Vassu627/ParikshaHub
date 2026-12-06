import amqp from "amqplib";
import { PrismaClient } from "../../../services/scoring/generated/prisma/index.js";
import { QUEUES, assertJobQueue, EventBroker } from "@parikshahub/shared";

const db = new PrismaClient();
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
const slowMs = Number(process.env.SCORE_SLEEP_MS ?? 50);

async function processJob(jobId: string) {
  const job = await db.rescoreJob.findUnique({ where: { id: jobId } });
  if (!job || job.status === "COMPLETED") return;

  let cursor = job.cursor;
  while (cursor < job.sheetIds.length) {
    const sheetId = job.sheetIds[cursor]!;
    await db.sheetScore.upsert({
      where: { sheetId_keyVersion: { sheetId, keyVersion: job.keyVersion } },
      create: {
        sheetId,
        keyVersion: job.keyVersion,
        rawMarks: 10,
        wrongCount: 1,
        objectKey: `obj/${sheetId}`,
      },
      update: { rawMarks: 10, wrongCount: 1 },
    });
    await broker.publish(
      "result.candidate.updated",
      {
        examId: job.examId,
        applicantId: `app-${sheetId}`,
        marks: 10,
        rank: cursor + 1,
        revision: job.keyVersion,
      },
      `rescore-${jobId}`
    );
    cursor += 1;
    await db.rescoreJob.update({
      where: { id: jobId },
      data: { cursor, status: cursor >= job.sheetIds.length ? "COMPLETED" : "RUNNING" },
    });
    if (slowMs > 0) await new Promise((r) => setTimeout(r, slowMs));
  }
}

async function main() {
  await broker.connect();
  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.scoringRescore);
  await ch.prefetch(1);

  await ch.consume(QUEUES.scoringRescore, async (msg) => {
    if (!msg) return;
    try {
      const body = JSON.parse(msg.content.toString()) as { jobId: string };
      await processJob(body.jobId);
      ch.ack(msg);
    } catch (e) {
      console.error("rescore failed", e);
      ch.nack(msg, false, true);
    }
  });

  console.log("scoring worker running", process.env.WORKER_NAME ?? "default");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});