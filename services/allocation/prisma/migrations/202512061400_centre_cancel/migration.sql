ALTER TABLE "allocation"."Centre" ADD COLUMN "cancelled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "allocation"."CentreNotification" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CentreNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CentreNotification_applicantId_examId_kind_channel_key" ON "allocation"."CentreNotification"("applicantId", "examId", "kind", "channel");