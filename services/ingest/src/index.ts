import express from "express";
import { PrismaClient, UploadStatus } from "../generated/prisma/index.js";
import { S3Client } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { EventBroker, correlationId, CORRELATION_HEADER, putObject, prepareObjectStore } from "@parikshahub/shared";

const port = Number(process.env.PORT ?? 3003);
const db = new PrismaClient();
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");

const s3 = new S3Client({
  region: "us-east-1",
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "pariksha",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "parikshaminio",
  },
});

const app = express();
app.use(express.raw({ type: "application/octet-stream", limit: "20mb" }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => res.json({ ok: true, service: "ingest" }));

app.get("/reports/corrupt", async (_req, res) => {
  const rows = await db.corruptSheetReport.findMany({ orderBy: { reportedAt: "desc" }, take: 200 });
  res.json(rows);
});

app.post("/uploads/start", async (req, res) => {
  const { batchId, sheetId, districtHub, totalBytes } = req.body as {
    batchId: string;
    sheetId: string;
    districtHub: string;
    totalBytes: number;
  };
  const existing = await db.uploadSession.findUnique({
    where: { batchId_sheetId: { batchId, sheetId } },
  });
  if (existing?.status === UploadStatus.COMPLETED) {
    return res.json({ session: existing, resumed: false, alreadyComplete: true });
  }
  const session =
    existing ??
    (await db.uploadSession.create({
      data: { batchId, sheetId, districtHub, totalBytes },
    }));
  res.json({ session, resumed: !!existing, alreadyComplete: false });
});

app.put("/uploads/:sessionId/chunk", async (req, res) => {
  const session = await db.uploadSession.findUnique({ where: { id: req.params.sessionId } });
  if (!session || session.status === UploadStatus.COMPLETED) {
    return res.status(400).json({ error: "invalid session" });
  }
  const chunk = req.body as Buffer;
  const bytesReceived = session.bytesReceived + chunk.length;
  const updated = await db.uploadSession.update({
    where: { id: session.id },
    data: { bytesReceived },
  });
  res.json(updated);
});

app.post("/uploads/:sessionId/complete", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { contentBase64, corrupt } = req.body as { contentBase64: string; corrupt?: boolean };
  const session = await db.uploadSession.findUnique({ where: { id: req.params.sessionId } });
  if (!session) return res.status(404).json({ error: "not found" });

  if (corrupt) {
    const report = await db.corruptSheetReport.upsert({
      where: { sheetId_batchId: { sheetId: session.sheetId, batchId: session.batchId } },
      create: {
        sheetId: session.sheetId,
        batchId: session.batchId,
        districtHub: session.districtHub,
      },
      update: {},
    });
    await db.uploadSession.update({
      where: { id: session.id },
      data: { status: UploadStatus.CORRUPT, completedAt: new Date() },
    });
    await broker.publish(
      "sheet.corrupt",
      { sheetId: session.sheetId, batchId: session.batchId, districtHub: session.districtHub },
      cid
    );
    return res.json({ corrupt: true, report });
  }

  const buf = Buffer.from(contentBase64, "base64");
  const contentHash = createHash("sha256").update(buf).digest("hex");

  const dup = await db.ingestedSheet.findUnique({ where: { contentHash } });
  if (dup) {
    await db.uploadSession.update({
      where: { id: session.id },
      data: {
        status: UploadStatus.COMPLETED,
        contentHash,
        objectKey: dup.objectKey,
        completedAt: new Date(),
      },
    });
    return res.json({ duplicate: true, sheet: dup });
  }

  const objectKey = `${session.districtHub}/${session.batchId}/${session.sheetId}.bin`;
  await putObject(s3, {
    bucket: process.env.S3_BUCKET ?? "answer-sheets",
    key: objectKey,
    body: buf,
  });

  try {
    const sheet = await db.ingestedSheet.create({
      data: {
        sheetId: session.sheetId,
        batchId: session.batchId,
        objectKey,
        contentHash,
        districtHub: session.districtHub,
      },
    });
    await db.uploadSession.update({
      where: { id: session.id },
      data: {
        status: UploadStatus.COMPLETED,
        contentHash,
        objectKey,
        completedAt: new Date(),
      },
    });
    await broker.publish(
      "sheet.uploaded",
      {
        uploadId: session.id,
        batchId: session.batchId,
        sheetId: session.sheetId,
        objectKey,
        contentHash,
        districtHub: session.districtHub,
      },
      cid
    );
    res.json({ duplicate: false, sheet });
  } catch {
    const existing = await db.ingestedSheet.findUnique({ where: { sheetId: session.sheetId } });
    res.json({ duplicate: true, sheet: existing });
  }
});

async function main() {
  await broker.connect();
  await prepareObjectStore(s3);
  const { execSync } = await import("node:child_process");
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit" });
  } catch (e) {
    console.error("migrate warning", e);
  }
  app.listen(port, () => console.log(`ingest listening on ${port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});