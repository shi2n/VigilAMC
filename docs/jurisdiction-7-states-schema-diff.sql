-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "jurisdictionV2Enabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Building" ADD COLUMN     "district" TEXT,
ADD COLUMN     "fscDate" TIMESTAMP(3),
ADD COLUMN     "jurisdictionNeedsReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "jurisdictionSource" TEXT,
ADD COLUMN     "pincode" TEXT,
ADD COLUMN     "stateCode" TEXT,
ADD COLUMN     "stateFields" JSONB;

-- AlterTable
ALTER TABLE "agency_credentials" ADD COLUMN     "stateCode" TEXT;

-- AlterTable
ALTER TABLE "inspection_reports" ADD COLUMN     "periodFrom" TIMESTAMP(3),
ADD COLUMN     "periodTo" TIMESTAMP(3),
ADD COLUMN     "resolvedSnapshotJson" TEXT,
ADD COLUMN     "rulesVersion" TEXT,
ADD COLUMN     "stateCode" TEXT,
ADD COLUMN     "templateKey" TEXT;

-- CreateTable
CREATE TABLE "agency_service_areas" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "stateCode" TEXT NOT NULL,
    "cityName" TEXT NOT NULL,
    "isHq" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agency_service_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_sequences" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "stateCode" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "report_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agency_service_areas_organizationId_idx" ON "agency_service_areas"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "agency_service_areas_organizationId_stateCode_cityName_key" ON "agency_service_areas"("organizationId", "stateCode", "cityName");

-- CreateIndex
CREATE INDEX "report_sequences_organizationId_idx" ON "report_sequences"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "report_sequences_organizationId_stateCode_period_key" ON "report_sequences"("organizationId", "stateCode", "period");

-- CreateIndex
CREATE INDEX "Building_organizationId_stateCode_idx" ON "Building"("organizationId", "stateCode");

-- CreateIndex
CREATE INDEX "agency_credentials_organizationId_stateCode_idx" ON "agency_credentials"("organizationId", "stateCode");

-- AddForeignKey
ALTER TABLE "agency_service_areas" ADD CONSTRAINT "agency_service_areas_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_sequences" ADD CONSTRAINT "report_sequences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

