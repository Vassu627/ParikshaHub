import express from "express";
import { PrismaClient, SeatType, AdmitCardStatus } from "../generated/prisma/index.js";
import { EventBroker, QUEUES, assertJobQueue, correlationId, CORRELATION_HEADER } from "@parikshahub/shared";
import amqp from "amqplib";
import { runAllocation } from "./allocator.js";
import { reallocateDisplaced } from "./relocation.js";

const port = Number(process.env.PORT ?? 3002);
const db = new PrismaClient();
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true, service: "allocation" }));

app.post("/centres/seed", async (req, res) => {
  const { centres } = req.body as { centres: Array<{
    id: string; examId: string; districtId: string; shiftId: string;
    totalSeats: number; groundFloorSeats: number; scribeSeats: number;
  }> };
  await db.centre.createMany({ data: centres, skipDuplicates: true });
  res.json({ count: centres.length });
});

app.post("/candidates", async (req, res) => {
  const data = req.body;
  try {
    const row = await db.candidatePreference.create({ data });
    res.status(201).json(row);
  } catch (e: unknown) {
    const err = e as { code?: string };
    if (err.code === "P2002" && data.applicantId) {
      const existing = await db.candidatePreference.findUnique({
        where: { applicantId: data.applicantId },
      });
      if (existing) return res.status(200).json(existing);
    }
    throw e;
  }
});

app.post("/allocation/run", async (req, res) => {
  const { examId } = req.body as { examId: string };
  const centres = await db.centre.findMany({ where: { examId } });
  const candidates = await db.candidatePreference.findMany({ where: { examId } });
  const { allocations, checksum, unallocated } = runAllocation(
    centres.map((c) => ({
      id: c.id,
      districtId: c.districtId,
      shiftId: c.shiftId,
      totalSeats: c.totalSeats,
      groundFloorSeats: c.groundFloorSeats,
      scribeSeats: c.scribeSeats,
    })),
    candidates.map((c) => ({
      applicantId: c.applicantId,
      appliedAt: c.appliedAt.toISOString(),
      districtPrefs: c.districtPrefs as [string, string, string],
      needsGroundFloor: c.needsGroundFloor,
      needsScribe: c.needsScribe,
    }))
  );

  const applicantIds = candidates.map((c) => c.applicantId);
  const run = await db.$transaction(async (tx) => {
    const runRow = await tx.allocationRun.create({
      data: { examId, checksum, candidateCount: candidates.length },
    });
    await tx.seatAllocation.deleteMany({ where: { applicantId: { in: applicantIds } } });
    for (const a of allocations) {
      await tx.seatAllocation.create({
        data: {
          runId: runRow.id,
          applicantId: a.applicantId,
          centreId: a.centreId,
          seatType: a.seatType as SeatType,
        },
      });
    }
    return runRow;
  });

  const cid = correlationId(req.header(CORRELATION_HEADER));
  await broker.publish(
    "allocation.completed",
  { runId: run.id, examId, allocatedCount: allocations.length, checksum },
    cid
  );

  res.json({ run, allocations, unallocated, checksum });
});

app.post("/admit-cards/bulk", async (req, res) => {
  const { examId } = req.body as { examId: string };
  const prefs = await db.candidatePreference.findMany({ where: { examId } });
  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.admitCardsBulk);
  for (const p of prefs) {
    await db.admitCardArtifact.upsert({
      where: { applicantId: p.applicantId },
      create: { applicantId: p.applicantId, version: 0, objectKey: "", status: AdmitCardStatus.QUEUED },
      update: { status: AdmitCardStatus.QUEUED },
    });
    ch.sendToQueue(
      QUEUES.admitCardsBulk,
      Buffer.from(JSON.stringify({ jobId: `${p.applicantId}-bulk`, candidateId: p.applicantId, priority: "bulk" })),
      { persistent: true }
    );
  }
  await ch.close();
  await conn.close();
  res.json({ queued: prefs.length });
});

app.get("/allocations/:applicantId", async (req, res) => {
  const row = await db.seatAllocation.findFirst({
    where: { applicantId: req.params.applicantId },
    orderBy: { runId: "desc" },
  });
  res.json(row ?? { error: "not_found" });
});

app.get("/admit-cards/:applicantId/status", async (req, res) => {
  const row = await db.admitCardArtifact.findUnique({ where: { applicantId: req.params.applicantId } });
  res.json(row ?? { status: "NOT_FOUND" });
});

app.post("/admit-cards/urgent", async (req, res) => {
  const { applicantId } = req.body as { applicantId: string };
  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.admitCardsUrgent);
  await db.admitCardArtifact.upsert({
    where: { applicantId },
    create: { applicantId, version: 0, objectKey: "", status: AdmitCardStatus.QUEUED },
    update: { status: AdmitCardStatus.QUEUED, invalid: false },
  });
  ch.sendToQueue(
    QUEUES.admitCardsUrgent,
    Buffer.from(JSON.stringify({ jobId: `${applicantId}-urgent`, candidateId: applicantId, priority: "urgent" })),
    { persistent: true }
  );
  await ch.close();
  await conn.close();
  res.json({ queued: true, priority: "urgent" });
});

app.post("/centres/:centreId/cancel", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const centreId = req.params.centreId;
  const centre = await db.centre.findUnique({ where: { id: centreId } });
  if (!centre || centre.cancelled) return res.status(400).json({ error: "invalid centre" });

  const centres = await db.centre.findMany({ where: { examId: centre.examId } });
  const candidates = await db.candidatePreference.findMany({ where: { examId: centre.examId } });
  const examApplicantIds = candidates.map((c) => c.applicantId);
  const examCentreIds = centres.map((c) => c.id);

  const displaced = await db.seatAllocation.findMany({
    where: { centreId, applicantId: { in: examApplicantIds } },
  });
  const displacedIds = new Set(displaced.map((d) => d.applicantId));
  const fixed = await db.seatAllocation.findMany({
    where: {
      centreId: { in: examCentreIds.filter((id) => id !== centreId) },
      applicantId: { in: examApplicantIds },
    },
  });

  await db.centre.update({ where: { id: centreId }, data: { cancelled: true, totalSeats: 0 } });

  const { allocations, unallocated } = reallocateDisplaced(
    centres.map((c) => ({
      id: c.id,
      districtId: c.districtId,
      shiftId: c.shiftId,
      totalSeats: c.id === centreId ? 0 : c.totalSeats,
      groundFloorSeats: c.id === centreId ? 0 : c.groundFloorSeats,
      scribeSeats: c.id === centreId ? 0 : c.scribeSeats,
    })),
    candidates.map((c) => ({
      applicantId: c.applicantId,
      appliedAt: c.appliedAt.toISOString(),
      districtPrefs: c.districtPrefs as [string, string, string],
      needsGroundFloor: c.needsGroundFloor,
      needsScribe: c.needsScribe,
    })),
    displacedIds,
    fixed.map((f) => ({
      applicantId: f.applicantId,
      centreId: f.centreId,
      seatType: f.seatType as "STANDARD" | "GROUND_FLOOR" | "SCRIBE",
    }))
  );

  const applicantIds = candidates.map((c) => c.applicantId);
  try {
    await db.$transaction(async (tx) => {
      await tx.seatAllocation.deleteMany({ where: { applicantId: { in: applicantIds } } });
      const runRow = await tx.allocationRun.create({
        data: {
          examId: centre.examId,
          checksum: `cancel-${centreId}-${Date.now()}`,
          candidateCount: candidates.length,
        },
      });
      for (const a of allocations) {
        await tx.seatAllocation.create({
          data: {
            runId: runRow.id,
            applicantId: a.applicantId,
            centreId: a.centreId,
            seatType: a.seatType as SeatType,
          },
        });
      }
    });
  } catch (e) {
    console.error("centre cancel transaction failed", e);
    return res.status(500).json({ error: "cancel_failed" });
  }

  const conn = await amqp.connect(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
  const ch = await conn.createChannel();
  await assertJobQueue(ch, QUEUES.admitCardsUrgent);

  const moved = allocations.filter((a) => displacedIds.has(a.applicantId));
  for (const a of moved) {
    await db.admitCardArtifact.updateMany({
      where: { applicantId: a.applicantId },
      data: { invalid: true },
    });
    await db.admitCardArtifact.upsert({
      where: { applicantId: a.applicantId },
      create: { applicantId: a.applicantId, version: 0, objectKey: "", status: AdmitCardStatus.QUEUED },
      update: { status: AdmitCardStatus.QUEUED },
    });
    ch.sendToQueue(
      QUEUES.admitCardsUrgent,
      Buffer.from(JSON.stringify({ jobId: `${a.applicantId}-reissue`, candidateId: a.applicantId, priority: "urgent" })),
      { persistent: true }
    );
    try {
      await db.centreNotification.create({
        data: {
          applicantId: a.applicantId,
          examId: centre.examId,
          kind: "centre_cancelled",
          channel: "sms",
        },
      });
      await broker.publish(
        "notification.requested",
        { applicantId: a.applicantId, examId: centre.examId, channel: "sms", template: "centre_moved" },
        cid
      );
    } catch {
      // duplicate notification suppressed (once per channel)
    }
  }
  await ch.close();
  await conn.close();

  res.json({ centreId, movedCount: moved.length, unallocated });
});

async function main() {
  await broker.connect();
  const { execSync } = await import("node:child_process");
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit" });
  } catch (e) {
    console.error("migrate warning", e);
  }
  app.listen(port, () => console.log(`allocation listening on ${port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});