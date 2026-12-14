-- CreateEnum
CREATE TYPE "AiReportType" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'COOK_PLAN');

-- CreateTable
CREATE TABLE "AiReport" (
    "id" TEXT NOT NULL,
    "type" "AiReportType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT true,
    "telegramSentAt" TIMESTAMP(3),
    "telegramError" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiReport_type_periodStart_key" ON "AiReport"("type", "periodStart");

-- AddForeignKey
ALTER TABLE "AiReport" ADD CONSTRAINT "AiReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
