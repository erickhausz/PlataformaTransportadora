-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('OPEN', 'PAID', 'VOID');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RouteDocumentKind" ADD VALUE 'RATE_CON';
ALTER TYPE "RouteDocumentKind" ADD VALUE 'INVOICE';

-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "addressLine1" TEXT,
ADD COLUMN     "addressLine2" TEXT,
ADD COLUMN     "billingEmail" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "ein" TEXT,
ADD COLUMN     "invoiceSeq" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "invoiceSeqYear" INTEGER,
ADD COLUMN     "logoMime" TEXT,
ADD COLUMN     "logoPath" TEXT,
ADD COLUMN     "paymentInstructions" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "remitToAddress" TEXT,
ADD COLUMN     "remitToFactoring" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "remitToName" TEXT,
ADD COLUMN     "settlementSeq" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "settlementSeqYear" INTEGER,
ADD COLUMN     "state" CHAR(2),
ADD COLUMN     "zip" TEXT;

-- AlterTable
ALTER TABLE "DriverExpense" ADD COLUMN     "settlementId" TEXT;

-- AlterTable
ALTER TABLE "Route" ADD COLUMN     "commodity" TEXT,
ADD COLUMN     "deliveryAppointment" TEXT,
ADD COLUMN     "pickupAppointment" TEXT,
ADD COLUMN     "settlementId" TEXT,
ADD COLUMN     "weightLbs" INTEGER;

-- CreateTable
CREATE TABLE "PodSignature" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "driverId" TEXT,
    "receiverName" TEXT NOT NULL,
    "signaturePath" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lat" DOUBLE PRECISION,
    "lon" DOUBLE PRECISION,
    "accuracyM" DOUBLE PRECISION,
    "osdTypes" TEXT[],
    "osdNotes" TEXT,
    "osdPhotoPaths" TEXT[],
    "documentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PodSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "issuedAt" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "termsDays" INTEGER NOT NULL,
    "billToName" TEXT NOT NULL,
    "billToInfo" TEXT,
    "lines" JSONB NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "documentId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverSettlement" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "details" JSONB NOT NULL,
    "earnings" DECIMAL(12,2) NOT NULL,
    "reimbursements" DECIMAL(12,2) NOT NULL,
    "deductions" DECIMAL(12,2) NOT NULL,
    "netPay" DECIMAL(12,2) NOT NULL,
    "paidAt" DATE NOT NULL,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriverSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PodSignature_routeId_key" ON "PodSignature"("routeId");

-- CreateIndex
CREATE UNIQUE INDEX "PodSignature_documentId_key" ON "PodSignature"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_routeId_key" ON "Invoice"("routeId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_documentId_key" ON "Invoice"("documentId");

-- CreateIndex
CREATE INDEX "Invoice_companyId_issuedAt_idx" ON "Invoice"("companyId", "issuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_companyId_number_key" ON "Invoice"("companyId", "number");

-- CreateIndex
CREATE INDEX "DriverSettlement_companyId_driverId_periodStart_idx" ON "DriverSettlement"("companyId", "driverId", "periodStart");

-- CreateIndex
CREATE UNIQUE INDEX "DriverSettlement_companyId_number_key" ON "DriverSettlement"("companyId", "number");

-- CreateIndex
CREATE INDEX "DriverExpense_settlementId_idx" ON "DriverExpense"("settlementId");

-- CreateIndex
CREATE INDEX "Route_settlementId_idx" ON "Route"("settlementId");

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "DriverSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverExpense" ADD CONSTRAINT "DriverExpense_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "DriverSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PodSignature" ADD CONSTRAINT "PodSignature_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PodSignature" ADD CONSTRAINT "PodSignature_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PodSignature" ADD CONSTRAINT "PodSignature_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverSettlement" ADD CONSTRAINT "DriverSettlement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverSettlement" ADD CONSTRAINT "DriverSettlement_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

