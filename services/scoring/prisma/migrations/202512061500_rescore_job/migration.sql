CREATE TABLE "scoring"."RescoreJob" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "cursor" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL,
    "sheetIds" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RescoreJob_pkey" PRIMARY KEY ("id")
);