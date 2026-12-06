import express from "express";
import { PrismaClient } from "../generated/prisma/index.js";
import { EventBroker, CORRELATION_HEADER, correlationId } from "@parikshahub/shared";
import { PaymentService } from "./payments.js";
import { ObjectionService } from "./objections.js";
import { PaymentPurpose, PaymentStatus } from "../generated/prisma/index.js";

const port = Number(process.env.PORT ?? 3001);
const db = new PrismaClient();
const broker = new EventBroker(process.env.RABBIT_URL ?? "amqp://pariksha:pariksha@localhost:5672");
const paymentSimUrl = process.env.PAYMENT_SIM_URL ?? "http://localhost:3101";
const payments = new PaymentService(db, broker, paymentSimUrl);
const objections = new ObjectionService(db, paymentSimUrl);

const app = express();
app.use(express.json());

app.use((req, _res, next) => {
  req.headers[CORRELATION_HEADER] = correlationId(req.header(CORRELATION_HEADER));
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "applications" }));

app.post("/applicants", async (req, res) => {
  const { examId, fullName, dob, feeWaiver } = req.body as {
    examId: string;
    fullName: string;
    dob: string;
    feeWaiver?: boolean;
  };
  const applicant = await db.applicant.create({
    data: { examId, fullName, dob: new Date(dob), feeWaiver: !!feeWaiver },
  });
  res.status(201).json(applicant);
});

app.post("/payments/initiate", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { applicantId, idempotencyKey } = req.body as { applicantId: string; idempotencyKey: string };
  try {
    const intent = await payments.initiatePayment(applicantId, idempotencyKey, cid);
    res.json(intent);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : "failed" });
  }
});

app.post("/internal/payments/callback", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { gatewayEventId, paymentIntentId, gatewayPaymentId, status } = req.body as {
    gatewayEventId: string;
    paymentIntentId: string;
    gatewayPaymentId: string;
    status: "SUCCEEDED" | "FAILED";
  };
  const intent = await payments.handleCallback(
    gatewayEventId,
    paymentIntentId,
    gatewayPaymentId,
    status,
    cid,
    req.body
  );
  if (
    intent?.purpose === PaymentPurpose.OBJECTION_FEE &&
    intent.status === PaymentStatus.SUCCEEDED
  ) {
    await objections.markPaymentReceived(intent.id);
  }
  res.json(intent);
});

app.post("/internal/refunds/callback", async (req, res) => {
  const { gatewayEventId, refundId, gatewayRefundId, status } = req.body as {
    gatewayEventId: string;
    refundId: string;
    gatewayRefundId: string;
    status: "SUCCEEDED" | "FAILED";
  };
  const refund = await objections.handleRefundCallback(
    gatewayEventId,
    refundId,
    gatewayRefundId,
    status,
    req.body
  );
  res.json(refund);
});

app.post("/objections/file", async (req, res) => {
  const { applicantId, examId, questionNumber, idempotencyKey } = req.body as {
    applicantId: string;
    examId: string;
    questionNumber: number;
    idempotencyKey: string;
  };
  try {
    const out = await objections.fileObjection(
      applicantId,
      examId,
      questionNumber,
      idempotencyKey
    );
    res.status(201).json(out);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : "failed" });
  }
});

app.post("/objections/adjudicate", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { items } = req.body as { items: Array<{ objectionId: string; upheld: boolean }> };
  const results = await objections.adjudicate(items, cid);
  res.json({ results });
});

app.get("/objections/stats/:examId", async (req, res) => {
  res.json(await objections.statsForExam(req.params.examId));
});

app.post("/payments/start-gateway", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { paymentIntentId, idempotencyKey, mode } = req.body as {
    paymentIntentId: string;
    idempotencyKey: string;
    mode?: string;
  };
  const out = await payments.startGateway(paymentIntentId, idempotencyKey, cid, mode);
  res.status(out.timeout ? 504 : 200).json(out);
});

app.post("/payments/reconcile", async (req, res) => {
  const cid = correlationId(req.header(CORRELATION_HEADER));
  const { paymentIntentId } = req.body as { paymentIntentId: string };
  const intent = await payments.reconcileFromGateway(paymentIntentId, cid);
  res.json(intent);
});

app.get("/payments/by-applicant/:applicantId", async (req, res) => {
  const list = await db.paymentIntent.findMany({
    where: { applicantId: req.params.applicantId },
    orderBy: { createdAt: "desc" },
  });
  res.json(list);
});

async function main() {
  await broker.connect();
  const { execSync } = await import("node:child_process");
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit" });
  } catch (e) {
    console.error("migrate warning", e);
  }
  app.listen(port, () => console.log(`applications listening on ${port}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});