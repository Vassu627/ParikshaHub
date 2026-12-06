ALTER TYPE "ingest"."UploadStatus" ADD VALUE 'CORRUPT';

CREATE TABLE "ingest"."CorruptSheetReport" (
    "id" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "districtHub" TEXT NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CorruptSheetReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CorruptSheetReport_sheetId_batchId_key" ON "ingest"."CorruptSheetReport"("sheetId", "batchId");