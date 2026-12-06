CREATE SCHEMA IF NOT EXISTS applications;

CREATE TYPE "applications"."PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

CREATE TABLE "applications"."Applicant" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "dob" DATE NOT NULL,
    "feeWaiver" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Applicant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "applications"."PaymentIntent" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "status" "applications"."PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "gatewayPaymentId" TEXT,
    "succeededAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentIntent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "applications"."PaymentCallback" (
    "id" TEXT NOT NULL,
    "paymentIntentId" TEXT NOT NULL,
    "gatewayEventId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentCallback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentIntent_idempotencyKey_key" ON "applications"."PaymentIntent"("idempotencyKey");
CREATE UNIQUE INDEX "PaymentIntent_gatewayPaymentId_key" ON "applications"."PaymentIntent"("gatewayPaymentId");
CREATE UNIQUE INDEX "PaymentCallback_gatewayEventId_key" ON "applications"."PaymentCallback"("gatewayEventId");
CREATE INDEX "Applicant_examId_idx" ON "applications"."Applicant"("examId");
CREATE INDEX "PaymentIntent_applicantId_idx" ON "applications"."PaymentIntent"("applicantId");

ALTER TABLE "applications"."PaymentIntent" ADD CONSTRAINT "PaymentIntent_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "applications"."Applicant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "applications"."PaymentCallback" ADD CONSTRAINT "PaymentCallback_paymentIntentId_fkey" FOREIGN KEY ("paymentIntentId") REFERENCES "applications"."PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;