-- CreateEnum
CREATE TYPE "RouteDocumentKind" AS ENUM ('BOL', 'POD', 'OTHER');

-- CreateEnum
CREATE TYPE "RouteEventType" AS ENUM ('PICKUP_CHECK_IN', 'PICKUP_CHECK_OUT', 'DELIVERY_CHECK_IN', 'DELIVERY_CHECK_OUT');

-- CreateEnum
CREATE TYPE "DriverLogType" AS ENUM ('ODOMETER_START', 'ODOMETER_END', 'STATE_ENTRY');

-- CreateEnum
CREATE TYPE "InspectionKind" AS ENUM ('PRE_TRIP', 'POST_TRIP');

-- CreateEnum
CREATE TYPE "VehicleDocumentType" AS ENUM ('CAB_CARD', 'INSURANCE', 'ANNUAL_INSPECTION', 'IFTA_LICENSE', 'PERMIT', 'LEASE_CONTRACT', 'OTHER');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExpensePaidBy" AS ENUM ('COMPANY_CARD', 'DRIVER');

-- AlterTable
ALTER TABLE "Driver" ADD COLUMN     "accessToken" TEXT,
ADD COLUMN     "failedPinCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "pinHash" TEXT,
ADD COLUMN     "pinLockedUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "reimbursable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "RouteDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "driverId" TEXT,
    "kind" "RouteDocumentKind" NOT NULL,
    "path" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RouteDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "driverId" TEXT,
    "type" "RouteEventType" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lat" DOUBLE PRECISION,
    "lon" DOUBLE PRECISION,
    "accuracyM" DOUBLE PRECISION,

    CONSTRAINT "RouteEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "truckId" TEXT,
    "routeId" TEXT,
    "type" "DriverLogType" NOT NULL,
    "odometer" INTEGER,
    "state" CHAR(2),
    "lat" DOUBLE PRECISION,
    "lon" DOUBLE PRECISION,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriverLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DvirInspection" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "truckId" TEXT,
    "trailerId" TEXT,
    "kind" "InspectionKind" NOT NULL,
    "items" JSONB NOT NULL,
    "hasDefects" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "photoPaths" TEXT[],
    "odometer" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedNote" TEXT,

    CONSTRAINT "DvirInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleDocument" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "truckId" TEXT,
    "trailerId" TEXT,
    "type" "VehicleDocumentType" NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER,
    "expiresAt" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverExpense" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "truckId" TEXT,
    "routeId" TEXT,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "paidBy" "ExpensePaidBy" NOT NULL,
    "receiptPath" TEXT NOT NULL,
    "receiptName" TEXT NOT NULL,
    "receiptMime" TEXT NOT NULL,
    "scan" JSONB,
    "amount" DECIMAL(12,2),
    "date" DATE,
    "vendor" TEXT,
    "category" "TransactionCategory",
    "state" CHAR(2),
    "gallons" DECIMAL(10,3),
    "pricePerGallon" DECIMAL(6,3),
    "note" TEXT,
    "rejectionReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "transactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriverExpense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RouteDocument_routeId_idx" ON "RouteDocument"("routeId");

-- CreateIndex
CREATE INDEX "RouteEvent_companyId_at_idx" ON "RouteEvent"("companyId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "RouteEvent_routeId_type_key" ON "RouteEvent"("routeId", "type");

-- CreateIndex
CREATE INDEX "DriverLog_companyId_at_idx" ON "DriverLog"("companyId", "at");

-- CreateIndex
CREATE INDEX "DriverLog_truckId_at_idx" ON "DriverLog"("truckId", "at");

-- CreateIndex
CREATE INDEX "DvirInspection_companyId_hasDefects_resolvedAt_idx" ON "DvirInspection"("companyId", "hasDefects", "resolvedAt");

-- CreateIndex
CREATE INDEX "VehicleDocument_truckId_idx" ON "VehicleDocument"("truckId");

-- CreateIndex
CREATE INDEX "VehicleDocument_trailerId_idx" ON "VehicleDocument"("trailerId");

-- CreateIndex
CREATE UNIQUE INDEX "DriverExpense_transactionId_key" ON "DriverExpense"("transactionId");

-- CreateIndex
CREATE INDEX "DriverExpense_companyId_status_createdAt_idx" ON "DriverExpense"("companyId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DriverExpense_driverId_createdAt_idx" ON "DriverExpense"("driverId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Driver_accessToken_key" ON "Driver"("accessToken");

-- AddForeignKey
ALTER TABLE "RouteDocument" ADD CONSTRAINT "RouteDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteDocument" ADD CONSTRAINT "RouteDocument_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteDocument" ADD CONSTRAINT "RouteDocument_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteEvent" ADD CONSTRAINT "RouteEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteEvent" ADD CONSTRAINT "RouteEvent_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteEvent" ADD CONSTRAINT "RouteEvent_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverLog" ADD CONSTRAINT "DriverLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverLog" ADD CONSTRAINT "DriverLog_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverLog" ADD CONSTRAINT "DriverLog_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverLog" ADD CONSTRAINT "DriverLog_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DvirInspection" ADD CONSTRAINT "DvirInspection_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DvirInspection" ADD CONSTRAINT "DvirInspection_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DvirInspection" ADD CONSTRAINT "DvirInspection_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DvirInspection" ADD CONSTRAINT "DvirInspection_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleDocument" ADD CONSTRAINT "VehicleDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleDocument" ADD CONSTRAINT "VehicleDocument_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleDocument" ADD CONSTRAINT "VehicleDocument_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverExpense" ADD CONSTRAINT "DriverExpense_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverExpense" ADD CONSTRAINT "DriverExpense_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverExpense" ADD CONSTRAINT "DriverExpense_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverExpense" ADD CONSTRAINT "DriverExpense_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverExpense" ADD CONSTRAINT "DriverExpense_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

