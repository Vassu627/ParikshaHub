CREATE TYPE "applications"."PaymentPurpose" AS ENUM ('EXAM_FEE', 'OBJECTION_FEE');
CREATE TYPE "applications"."ObjectionStatus" AS ENUM ('PAYMENT_PENDING', 'PENDING_REVIEW', 'UPHELD', 'REJECTED');
CREATE TYPE "applications"."RefundStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

ALTER TABLE "applications"."PaymentIntent" ADD COLUMN "purpose" "applications"."PaymentPurpose" NOT NULL DEFAULT 'EXAM_FEE';
CREATE INDEX "PaymentIntent_purpose_idx" ON "applications"."PaymentIntent"("purpose");

CREATE TABLE "applications"."Objection" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "questionNumber" INTEGER NOT NULL,
    "paymentIntentId" TEXT NOT NULL,
    "status" "applications"."ObjectionStatus" NOT NULL DEFAULT 'PAYMENT_PENDING',
    CONSTRAINT "Objection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Objection_paymentIntentId_key" ON "applications"."Objection"("paymentIntentId");
CREATE UNIQUE INDEX "Objection_applicantId_examId_questionNumber_key" ON "applications"."Objection"("applicantId", "examId", "questionNumber");
CREATE INDEX "Objection_examId_status_idx" ON "applications"."Objection"("examId", "status");

CREATE TABLE "applications"."Refund" (
    "id" TEXT NOT NULL,
    "objectionId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "status" "applications"."RefundStatus" NOT NULL DEFAULT 'PENDING',
    "gatewayRefundId" TEXT,
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Refund_objectionId_key" ON "applications"."Refund"("objectionId");
CREATE UNIQUE INDEX "Refund_gatewayRefundId_key" ON "applications"."Refund"("gatewayRefundId");

CREATE TABLE "applications"."RefundCallback" (
    "id" TEXT NOT NULL,
    "refundId" TEXT NOT NULL,
    "gatewayEventId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefundCallback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RefundCallback_gatewayEventId_key" ON "applications"."RefundCallback"("gatewayEventId");

ALTER TABLE "applications"."Objection" ADD CONSTRAINT "Objection_paymentIntentId_fkey" FOREIGN KEY ("paymentIntentId") REFERENCES "applications"."PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "applications"."Refund" ADD CONSTRAINT "Refund_objectionId_fkey" FOREIGN KEY ("objectionId") REFERENCES "applications"."Objection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "applications"."RefundCallback" ADD CONSTRAINT "RefundCallback_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "applications"."Refund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;