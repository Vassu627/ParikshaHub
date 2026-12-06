import express from "express";
import { Redis } from "ioredis";
import { EventBroker, now, setClock, CORRELATION_HEADER, correlationId } from "@parikshahub/shared";
import { enqueueResultNotifications } from "./notify.js";

const port = Number(process.env.PORT ?? 3005);
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");

const app = express();
app.use(express.json());

function publishKey(examId: string) {
  return `results:publish:${examId}`;
}
function entryKey(examId: string, applicantId: string) {
  return `results:entry:${examId}:${applicantId}`;
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "results" }));

app.get("/results/:examId/candidates/:applicantId", async (req, res) => {
  const { examId, applicantId } = req.params;
  const publishAt = await redis.get(publishKey(examId));
  if (!publishAt) return res.status(404).json({ error: "not_scheduled" });
  if (now().getTime() < Date.parse(publishAt)) {
    return res.status(403).json({ error: "not_yet_published", publishAt });
  }
  const raw = await redis.get(entryKey(examId, applicantId));
  if (!raw) return res.status(404).json({ error: "not_found" });
  res.json(JSON.parse(raw));
});

app.post("/internal/entries", async (req, res) => {
  const { examId, entries } = req.body as {
    examId: string;
    entries: Array<{ applicantId: string; marks: number; rank: number; revision: number }>;
  };
  const pipe = redis.pipeline();
  for (const e of entries) {
    pipe.set(entryKey(examId, e.applicantId), JSON.stringify(e));
  }
  await pipe.exec();
  res.json({ stored: entries.length });
});

app.post("/internal/schedule-publish", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { examId, announceAt, notifyApplicantIds } = req.body as {
    examId: string;
    announceAt: string;
    notifyApplicantIds?: string[];
  };
  await redis.set(publishKey(examId), announceAt);
  await broker.publish("result.publication.scheduled", { examId, announceAt }, cid);
  if (notifyApplicantIds?.length) {
    await enqueueResultNotifications(
      process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672",
      examId,
      notifyApplicantIds
    );
  }
  res.json({ examId, announceAt });
});

app.post("/internal/notify-batch", async (req, res) => {
  const { examId, applicantIds } = req.body as { examId: string; applicantIds: string[] };
  await enqueueResultNotifications(
    process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672",
    examId,
    applicantIds
  );
  res.json({ queued: applicantIds.length });
});

app.post("/internal/clock", async (req, res) => {
  const { iso } = req.body as { iso: string };
  setClock(iso);
  res.json({ now: now().toISOString() });
});

async function main() {
  await broker.connect();
  await broker.subscribe("result.candidate.updated", async (env) => {
    const p = env.payload as {
      examId: string;
      applicantId: string;
      marks: number;
      rank: number;
      revision: number;
    };
    await redis.set(entryKey(p.examId, p.applicantId), JSON.stringify(p));
  });
  app.listen(port, () => console.log(`results read-model on ${port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});