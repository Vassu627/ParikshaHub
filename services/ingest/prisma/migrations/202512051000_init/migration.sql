CREATE SCHEMA IF NOT EXISTS ingest;

CREATE TYPE "ingest"."UploadStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'FAILED');

CREATE TABLE "ingest"."UploadSession" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "districtHub" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "bytesReceived" INTEGER NOT NULL DEFAULT 0,
    "totalBytes" INTEGER NOT NULL,
    "contentHash" TEXT,
    "objectKey" TEXT,
    "status" "ingest"."UploadStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "UploadSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UploadSession_batchId_sheetId_key" ON "ingest"."UploadSession"("batchId", "sheetId");

CREATE TABLE "ingest"."IngestedSheet" (
    "id" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "districtHub" TEXT NOT NULL,
    "ingestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IngestedSheet_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IngestedSheet_sheetId_key" ON "ingest"."IngestedSheet"("sheetId");
CREATE UNIQUE INDEX "IngestedSheet_contentHash_key" ON "ingest"."IngestedSheet"("contentHash");