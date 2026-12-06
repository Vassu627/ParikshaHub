CREATE SCHEMA IF NOT EXISTS allocation;

CREATE TYPE "allocation"."SeatType" AS ENUM ('STANDARD', 'GROUND_FLOOR', 'SCRIBE');
CREATE TYPE "allocation"."AdmitCardStatus" AS ENUM ('QUEUED', 'GENERATING', 'READY', 'FAILED');

CREATE TABLE "allocation"."Centre" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "totalSeats" INTEGER NOT NULL,
    "groundFloorSeats" INTEGER NOT NULL,
    "scribeSeats" INTEGER NOT NULL,
    CONSTRAINT "Centre_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "allocation"."CandidatePreference" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "appliedAt" TIMESTAMP(3) NOT NULL,
    "districtPrefs" TEXT[],
    "needsGroundFloor" BOOLEAN NOT NULL DEFAULT false,
    "needsScribe" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "CandidatePreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CandidatePreference_applicantId_key" ON "allocation"."CandidatePreference"("applicantId");
CREATE INDEX "CandidatePreference_examId_appliedAt_idx" ON "allocation"."CandidatePreference"("examId", "appliedAt");
CREATE INDEX "Centre_examId_districtId_shiftId_idx" ON "allocation"."Centre"("examId", "districtId", "shiftId");

CREATE TABLE "allocation"."AllocationRun" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "candidateCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AllocationRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "allocation"."SeatAllocation" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "centreId" TEXT NOT NULL,
    "seatType" "allocation"."SeatType" NOT NULL,
    CONSTRAINT "SeatAllocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SeatAllocation_applicantId_key" ON "allocation"."SeatAllocation"("applicantId");

CREATE TABLE "allocation"."AdmitCardArtifact" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "objectKey" TEXT NOT NULL,
    "status" "allocation"."AdmitCardStatus" NOT NULL,
    "invalid" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdmitCardArtifact_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdmitCardArtifact_applicantId_key" ON "allocation"."AdmitCardArtifact"("applicantId");

ALTER TABLE "allocation"."SeatAllocation" ADD CONSTRAINT "SeatAllocation_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "allocation"."Centre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "allocation"."SeatAllocation" ADD CONSTRAINT "SeatAllocation_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "allocation"."CandidatePreference"("applicantId") ON DELETE RESTRICT ON UPDATE CASCADE;