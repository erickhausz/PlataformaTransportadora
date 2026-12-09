-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('BROKER', 'SHIPPER');

-- AlterEnum
ALTER TYPE "RouteStatus" ADD VALUE 'PLANNED';

-- AlterTable
ALTER TABLE "Route" ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "laneTemplateId" TEXT;

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "CustomerType" NOT NULL DEFAULT 'BROKER',
    "mcNumber" TEXT,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "paymentTermsDays" INTEGER NOT NULL DEFAULT 30,
    "defaultFactoringPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LaneTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "name" TEXT,
    "originLabel" TEXT NOT NULL,
    "originCity" TEXT NOT NULL,
    "originState" CHAR(2) NOT NULL,
    "originCoords" JSONB,
    "destinationLabel" TEXT NOT NULL,
    "destCity" TEXT NOT NULL,
    "destState" CHAR(2) NOT NULL,
    "destinationCoords" JSONB,
    "stops" JSONB,
    "loadedMiles" DECIMAL(8,1) NOT NULL,
    "deadheadMiles" DECIMAL(8,1) NOT NULL DEFAULT 0,
    "estimatedDriveHours" DECIMAL(6,2),
    "grossRate" DECIMAL(10,2) NOT NULL,
    "tolls" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "portFees" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lumperFees" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "otherCosts" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "weekdays" INTEGER[],
    "pickupTime" TEXT,
    "defaultTruckId" TEXT,
    "defaultTrailerId" TEXT,
    "defaultDriverId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LaneTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_companyId_name_key" ON "Customer"("companyId", "name");

-- CreateIndex
CREATE INDEX "LaneTemplate_companyId_active_idx" ON "LaneTemplate"("companyId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Route_laneTemplateId_pickupDate_key" ON "Route"("laneTemplateId", "pickupDate");

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_laneTemplateId_fkey" FOREIGN KEY ("laneTemplateId") REFERENCES "LaneTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaneTemplate" ADD CONSTRAINT "LaneTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaneTemplate" ADD CONSTRAINT "LaneTemplate_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

