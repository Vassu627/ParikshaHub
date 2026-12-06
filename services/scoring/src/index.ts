import express from "express";
import { PrismaClient } from "../generated/prisma/index.js";
import { EventBroker, QUEUES, assertJobQueue, correlationId, CORRELATION_HEADER } from "@parikshahub/shared";
import amqp from "amqplib";
import { scoreSheet, type KeyDef } from "./scoring.js";

const port = Number(process.env.PORT ?? 3004);
const db = new PrismaClient();
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true, service: "scoring" }));

app.post("/keys", async (req, res) => {
  const { examId, shiftId, version, answers, dropped, reason } = req.body as {
    examId: string;
    shiftId: string;
    version: number;
    answers: Record<string, string | string[]>;
    dropped?: number[];
    reason?: string;
  };
  const row = await db.answerKeyVersion.create({
    data: { examId, shiftId, version, answers, dropped: dropped ?? [], reason },
  });
  res.status(201).json(row);
});

app.post("/keys/revise", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { examId, shiftId, version, answers, dropped, reason } = req.body as {
    examId: string;
    shiftId: string;
    version: number;
    answers: Record<string, string | string[]>;
    dropped: number[];
    reason: string;
  };
  const row = await db.answerKeyVersion.create({
    data: { examId, shiftId, version, answers, dropped, reason },
  });
  const revision = await db.resultRevision.create({
    data: {
      examId,
      revision: version,
      reason,
      announceAt: new Date(),
    },
  });
  await broker.publish("answer_key.revised", { examId, keyVersion: version, shiftId, reason }, cid);

  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.scoringRescore);
  const sheetIds = Array.from({ length: 50 }, (_, i) => `sheet-${examId}-v${version}-${i}`);
  const rescoreJob = await db.rescoreJob.create({
    data: { id: revision.id, examId, keyVersion: version, total: sheetIds.length, sheetIds },
  });
  ch.sendToQueue(
    QUEUES.scoringRescore,
    Buffer.from(
      JSON.stringify({
        jobId: rescoreJob.id,
        examId,
        keyVersion: version,
        revisionId: revision.id,
      })
    ),
    { persistent: true }
  );
  await ch.close();
  await conn.close();
  res.json({ key: row, revision });
});

app.post("/score/demo", async (req, res) => {
  const { sheetId, objectKey, keyVersion, responses } = req.body as {
    sheetId: string;
    objectKey: string;
    keyVersion: number;
    responses: Record<number, string | null>;
    examId: string;
    shiftId: string;
  };
  const keyRow = await db.answerKeyVersion.findFirst({
    where: { version: keyVersion },
    orderBy: { createdAt: "desc" },
  });
  if (!keyRow) return res.status(400).json({ error: "key not found" });
  const key: KeyDef = {
    answers: keyRow.answers as Record<string, string | string[]>,
    dropped: keyRow.dropped,
  };
  const { raw, wrongCount } = scoreSheet(responses, key);
  const score = await db.sheetScore.upsert({
    where: { sheetId_keyVersion: { sheetId, keyVersion } },
    create: { sheetId, keyVersion, rawMarks: raw, wrongCount, objectKey },
    update: { rawMarks: raw, wrongCount, objectKey },
  });
  res.json(score);
});

app.post("/rescore/start", async (req, res) => {
  const { examId, keyVersion, sheetIds } = req.body as {
    examId: string;
    keyVersion: number;
    sheetIds: string[];
  };
  const job = await db.rescoreJob.create({
    data: {
      examId,
      keyVersion,
      total: sheetIds.length,
      sheetIds,
    },
  });
  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.scoringRescore);
  ch.sendToQueue(
    QUEUES.scoringRescore,
    Buffer.from(JSON.stringify({ jobId: job.id, examId, keyVersion })),
    { persistent: true }
  );
  await ch.close();
  await conn.close();
  res.status(201).json(job);
});

app.get("/rescore/:jobId", async (req, res) => {
  const job = await db.rescoreJob.findUnique({ where: { id: req.params.jobId } });
  res.json(job ?? { error: "not_found" });
});

app.post("/results/publish-readmodel", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { examId, entries, announceAt } = req.body as {
    examId: string;
    announceAt: string;
    entries: Array<{ applicantId: string; marks: number; rank: number; revision: number }>;
  };
  const resultsUrl = process.env.RESULTS_URL ?? "http://localhost:3005";
  await fetch(`${resultsUrl}/internal/entries`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ examId, entries }),
  });
  await fetch(`${resultsUrl}/internal/schedule-publish`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-correlation-id": cid },
    body: JSON.stringify({ examId, announceAt }),
  });
  for (const e of entries) {
    await broker.publish("result.candidate.updated", { examId, ...e }, cid);
  }
  res.json({ published: entries.length, announceAt });
});

app.get("/audit/:applicantId", async (req, res) => {
  const rows = await db.markChangeAudit.findMany({ where: { applicantId: req.params.applicantId } });
  res.json(rows);
});

async function main() {
  await broker.connect();
  const { execSync } = await import("node:child_process");
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit" });
  } catch (e) {
    console.error("migrate warning", e);
  }
  app.listen(port, () => console.log(`scoring listening on ${port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});