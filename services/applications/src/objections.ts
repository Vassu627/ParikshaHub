import {
  PrismaClient,
  PaymentPurpose,
  PaymentStatus,
  ObjectionStatus,
  RefundStatus,
} from "../generated/prisma/index.js";

export const OBJECTION_FEE_PAISE = 10_000;

export class ObjectionService {
  constructor(
    private readonly db: PrismaClient,
    private readonly paymentSimUrl: string
  ) {}

  async fileObjection(
    applicantId: string,
    examId: string,
    questionNumber: number,
    idempotencyKey: string
  ) {
    const existingIntent = await this.db.paymentIntent.findUnique({
      where: { idempotencyKey },
      include: { objection: true },
    });
    if (existingIntent?.objection) {
      return { objection: existingIntent.objection, paymentIntent: existingIntent };
    }

    const paymentIntent = await this.db.paymentIntent.create({
      data: {
        applicantId,
        idempotencyKey,
        purpose: PaymentPurpose.OBJECTION_FEE,
        amountPaise: OBJECTION_FEE_PAISE,
      },
    });

    try {
      const objection = await this.db.objection.create({
        data: {
          applicantId,
          examId,
          questionNumber,
          paymentIntentId: paymentIntent.id,
        },
      });
      return { objection, paymentIntent };
    } catch {
      const objection = await this.db.objection.findFirst({
        where: { applicantId, examId, questionNumber },
      });
      if (!objection) throw new Error("objection conflict");
      const intent = await this.db.paymentIntent.findUniqueOrThrow({
        where: { id: objection.paymentIntentId },
      });
      return { objection, paymentIntent: intent };
    }
  }

  async markPaymentReceived(paymentIntentId: string) {
    return this.db.objection.updateMany({
      where: { paymentIntentId, status: ObjectionStatus.PAYMENT_PENDING },
      data: { status: ObjectionStatus.PENDING_REVIEW },
    });
  }

  async adjudicate(
    items: Array<{ objectionId: string; upheld: boolean }>,
    correlationId: string
  ) {
    const results = [];
    for (const item of items) {
      const objection = await this.db.objection.findUnique({
        where: { id: item.objectionId },
        include: { paymentIntent: true },
      });
      if (!objection || objection.status !== ObjectionStatus.PENDING_REVIEW) {
        results.push({ objectionId: item.objectionId, skipped: true });
        continue;
      }
      if (!item.upheld) {
        await this.db.objection.update({
          where: { id: objection.id },
          data: { status: ObjectionStatus.REJECTED },
        });
        results.push({ objectionId: item.objectionId, upheld: false });
        continue;
      }
      await this.db.objection.update({
        where: { id: objection.id },
        data: { status: ObjectionStatus.UPHELD },
      });
      const refund = await this.issueRefund(objection.id, correlationId);
      results.push({ objectionId: item.objectionId, upheld: true, refund });
    }
    return results;
  }

  private async issueRefund(objectionId: string, correlationId: string) {
    const existing = await this.db.refund.findUnique({ where: { objectionId } });
    if (existing?.status === RefundStatus.COMPLETED) return existing;

    const refund =
      existing ??
      (await this.db.refund.create({
        data: {
          objectionId,
          amountPaise: OBJECTION_FEE_PAISE,
          gatewayRefundId: `gr-${objectionId}`,
        },
      }));

    if (refund.status === RefundStatus.COMPLETED) return refund;

    await fetch(`${this.paymentSimUrl}/refund`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-correlation-id": correlationId },
      body: JSON.stringify({
        refundId: refund.id,
        amountPaise: refund.amountPaise,
        gatewayRefundId: refund.gatewayRefundId,
        duplicateCallbacks: true,
      }),
    });

    return refund;
  }

  async handleRefundCallback(
    gatewayEventId: string,
    refundId: string,
    gatewayRefundId: string,
    status: "SUCCEEDED" | "FAILED",
    raw: unknown
  ) {
    try {
      await this.db.refundCallback.create({
        data: {
          gatewayEventId,
          refundId,
          payload: raw as object,
        },
      });
    } catch {
      return this.db.refund.findUnique({ where: { id: refundId } });
    }

    const refund = await this.db.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw new Error("refund not found");
    if (refund.status === RefundStatus.COMPLETED) return refund;

    if (status !== "SUCCEEDED") {
      return this.db.refund.update({
        where: { id: refundId },
        data: { status: RefundStatus.FAILED },
      });
    }

    return this.db.refund.update({
      where: { id: refundId },
      data: {
        status: RefundStatus.COMPLETED,
        gatewayRefundId,
        refundedAt: new Date(),
      },
    });
  }

  async statsForExam(examId: string) {
    const objections = await this.db.objection.count({ where: { examId } });
    const paid = await this.db.objection.count({
      where: {
        examId,
        paymentIntent: { status: PaymentStatus.SUCCEEDED },
      },
    });
    const upheld = await this.db.objection.count({
      where: { examId, status: ObjectionStatus.UPHELD },
    });
    const refundsCompleted = await this.db.refund.count({
      where: { status: RefundStatus.COMPLETED, objection: { examId } },
    });
    return { objections, paid, upheld, refundsCompleted };
  }
}