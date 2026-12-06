import express from "express";
import { randomUUID } from "node:crypto";

const port = Number(process.env.PORT ?? 3101);
const callbackUrl = process.env.CALLBACK_URL ?? "http://localhost:3001/internal/payments/callback";
const refundCallbackUrl =
  process.env.REFUND_CALLBACK_URL ?? "http://localhost:3001/internal/refunds/callback";

type Payment = {
  paymentIntentId: string;
  gatewayPaymentId: string;
  amountPaise: number;
  status: "PENDING" | "SUCCEEDED";
  idempotencyKey: string;
};

const payments = new Map<string, Payment>();

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true, service: "payment-sim" }));

app.post("/pay", async (req, res) => {
  const { paymentIntentId, amountPaise, idempotencyKey, mode } = req.body as {
    paymentIntentId: string;
    amountPaise: number;
    idempotencyKey: string;
    mode?: "timeout-then-duplicate-callback";
  };

  const gatewayPaymentId = `gp-${idempotencyKey}`;
  payments.set(gatewayPaymentId, {
    paymentIntentId,
    gatewayPaymentId,
    amountPaise,
    status: "SUCCEEDED",
    idempotencyKey,
  });

  if (mode === "timeout-then-duplicate-callback") {
    res.status(504).json({ error: "gateway timeout" });
    scheduleCallbacks(paymentIntentId, gatewayPaymentId, true);
    return;
  }

  res.json({ gatewayPaymentId, status: "PENDING" });
  scheduleCallbacks(paymentIntentId, gatewayPaymentId, false);
});

app.get("/status/:gatewayPaymentId", (req, res) => {
  const p = payments.get(req.params.gatewayPaymentId);
  if (!p) return res.status(404).json({ error: "not found" });
  res.json({ status: p.status, gatewayEventId: `status-${p.gatewayPaymentId}` });
});

/** Scenario 1: success callback twice, second may be delayed. */
function scheduleCallbacks(
  paymentIntentId: string,
  gatewayPaymentId: string,
  delayed: boolean
) {
  const fire = async (suffix: string, delayMs: number) => {
    await sleep(delayMs);
    const gatewayEventId = `cb-${gatewayPaymentId}-${suffix}`;
    await fetch(callbackUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gatewayEventId,
        paymentIntentId,
        gatewayPaymentId,
        status: "SUCCEEDED",
      }),
    }).catch((e) => console.error("callback failed", e));
  };
  void fire("1", delayed ? 1000 : 200);
  const lateMs = process.env.SCENARIO_FAST === "1" ? 2_000 : 3_600_000;
  void fire("2", delayed ? lateMs : 800);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

app.post("/refund", async (req, res) => {
  const { refundId, amountPaise, gatewayRefundId, duplicateCallbacks } = req.body as {
    refundId: string;
    amountPaise: number;
    gatewayRefundId: string;
    duplicateCallbacks?: boolean;
  };
  res.json({ gatewayRefundId, status: "PENDING" });
  const fire = async (suffix: string, delayMs: number) => {
    await sleep(delayMs);
    const gatewayEventId = `rf-${gatewayRefundId}-${suffix}`;
    await fetch(refundCallbackUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gatewayEventId,
        refundId,
        gatewayRefundId,
        status: "SUCCEEDED",
        amountPaise,
      }),
    }).catch((e) => console.error("refund callback failed", e));
  };
  void fire("1", 150);
  if (duplicateCallbacks) void fire("2", 400);
});

app.post("/scenario/inject", (req, res) => {
  res.json({ injected: req.body, jobId: randomUUID() });
});

app.listen(port, () => console.log(`payment-sim on ${port}`));