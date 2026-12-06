CREATE SCHEMA IF NOT EXISTS scoring;

CREATE TABLE "scoring"."AnswerKeyVersion" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "answers" JSONB NOT NULL,
    "dropped" INTEGER[],
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnswerKeyVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AnswerKeyVersion_examId_shiftId_version_key" ON "scoring"."AnswerKeyVersion"("examId", "shiftId", "version");

CREATE TABLE "scoring"."SheetScore" (
    "id" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "rawMarks" DOUBLE PRECISION NOT NULL,
    "wrongCount" INTEGER NOT NULL,
    "normalisedMarks" DOUBLE PRECISION,
    "normVersion" INTEGER,
    "objectKey" TEXT NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SheetScore_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SheetScore_sheetId_keyVersion_key" ON "scoring"."SheetScore"("sheetId", "keyVersion");

CREATE TABLE "scoring"."ResultRevision" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "announceAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ResultRevision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ResultRevision_examId_revision_key" ON "scoring"."ResultRevision"("examId", "revision");

CREATE TABLE "scoring"."MarkChangeAudit" (
    "id" TEXT NOT NULL,
    "applicantId" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "oldMarks" DOUBLE PRECISION NOT NULL,
    "newMarks" DOUBLE PRECISION NOT NULL,
    "explanation" TEXT NOT NULL,
    CONSTRAINT "MarkChangeAudit_pkey" PRIMARY KEY ("id")
);