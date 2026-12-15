-- AlterTable
ALTER TABLE "DvirInspection" ADD COLUMN     "inShopAt" TIMESTAMP(3),
ADD COLUMN     "maintenanceRecordId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "DvirInspection_maintenanceRecordId_key" ON "DvirInspection"("maintenanceRecordId");
