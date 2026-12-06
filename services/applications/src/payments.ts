import { PrismaClient, PaymentStatus, PaymentPurpose } from "../generated/prisma/index.js";
import { EventBroker } from "@parikshahub/shared";
import type { PaymentSucceededPayload } from "@parikshahub/shared";

const FEE_PAISE = 50_000;

export class PaymentService {
  constructor(
    private readonly db: PrismaClient,
    private readonly broker: EventBroker,
    private readonly paymentSimUrl: string
  ) {}

  async initiatePayment(
    applicantId: string,
    idempotencyKey: string,
    correlationId: string
  ) {
    const applicant = await this.db.applicant.findUnique({ where: { id: applicantId } });
    if (!applicant) throw new Error("applicant not found");

    if (applicant.feeWaiver) {
      return this.markSucceededWithoutGateway(applicantId, idempotencyKey, correlationId);
    }

    const existing = await this.db.paymentIntent.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    const intent = await this.db.paymentIntent.create({
      data: {
        applicantId,
        idempotencyKey,
        purpose: PaymentPurpose.EXAM_FEE,
        amountPaise: FEE_PAISE,
        status: PaymentStatus.PENDING,
      },
    });

    return intent;
  }

  async startGateway(
    paymentIntentId: string,
    idempotencyKey: string,
    correlationId: string,
    mode?: string
  ) {
    const intent = await this.db.paymentIntent.findUniqueOrThrow({ where: { id: paymentIntentId } });
    const res = await fetch(`${this.paymentSimUrl}/pay`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-correlation-id": correlationId },
      body: JSON.stringify({
        paymentIntentId: intent.id,
        amountPaise: intent.amountPaise,
        idempotencyKey,
        mode,
      }),
    });
    const gatewayPaymentId = `gp-${idempotencyKey}`;
    await this.db.paymentIntent.update({
      where: { id: intent.id },
      data: { gatewayPaymentId },
    });
    if (!res.ok) return { timeout: true, gatewayPaymentId };
    return { timeout: false, ...(await res.json()) };
  }

  private async markSucceededWithoutGateway(
    applicantId: string,
    idempotencyKey: string,
    correlationId: string
  ) {
    const intent = await this.db.paymentIntent.upsert({
      where: { idempotencyKey },
      create: {
        applicantId,
        idempotencyKey,
        purpose: PaymentPurpose.EXAM_FEE,
        amountPaise: 0,
        status: PaymentStatus.SUCCEEDED,
        succeededAt: new Date(),
        gatewayPaymentId: `waiver-${idempotencyKey}`,
      },
      update: {},
    });
    if (intent.status === PaymentStatus.SUCCEEDED) {
      await this.publishSuccess(intent, correlationId);
    }
    return intent;
  }

  async handleCallback(
    gatewayEventId: string,
    paymentIntentId: string,
    gatewayPaymentId: string,
    status: "SUCCEEDED" | "FAILED",
    correlationId: string,
    raw: unknown
  ) {
    try {
      await this.db.paymentCallback.create({
        data: {
          gatewayEventId,
          paymentIntentId,
          payload: raw as object,
        },
      });
    } catch {
      // Duplicate callback — idempotent no-op (invariant 1).
      return this.db.paymentIntent.findUnique({ where: { id: paymentIntentId } });
    }

    const intent = await this.db.paymentIntent.findUnique({ where: { id: paymentIntentId } });
    if (!intent) throw new Error("payment intent not found");

    if (intent.status === PaymentStatus.SUCCEEDED) {
      return intent;
    }

    if (status !== "SUCCEEDED") {
      return this.db.paymentIntent.update({
        where: { id: paymentIntentId },
        data: { status: PaymentStatus.FAILED },
      });
    }

    const updated = await this.db.paymentIntent.update({
      where: { id: paymentIntentId },
      data: {
        status: PaymentStatus.SUCCEEDED,
        gatewayPaymentId,
        succeededAt: new Date(),
      },
    });
    await this.publishSuccess(updated, correlationId);
    return updated;
  }

  async reconcileFromGateway(paymentIntentId: string, correlationId: string) {
    const intent = await this.db.paymentIntent.findUnique({ where: { id: paymentIntentId } });
    if (!intent?.gatewayPaymentId) return intent;
    if (intent.status === PaymentStatus.SUCCEEDED) return intent;

    const res = await fetch(
      `${this.paymentSimUrl}/status/${encodeURIComponent(intent.gatewayPaymentId)}`,
      { headers: { "x-correlation-id": correlationId } }
    );
    if (!res.ok) return intent;
    const body = (await res.json()) as { status: string; gatewayEventId: string };
    if (body.status === "SUCCEEDED") {
      return this.handleCallback(
        `status-${body.gatewayEventId}`,
        paymentIntentId,
        intent.gatewayPaymentId,
        "SUCCEEDED",
        correlationId,
        body
      );
    }
    return intent;
  }

  private async publishSuccess(
    intent: { id: string; applicantId: string; amountPaise: number; idempotencyKey: string; gatewayPaymentId: string | null },
    correlationId: string
  ) {
    const payload: PaymentSucceededPayload = {
      applicantId: intent.applicantId,
      gatewayPaymentId: intent.gatewayPaymentId ?? intent.id,
      amountPaise: intent.amountPaise,
      idempotencyKey: intent.idempotencyKey,
    };
    await this.broker.publish("payment.succeeded", payload, correlationId);
  }
}