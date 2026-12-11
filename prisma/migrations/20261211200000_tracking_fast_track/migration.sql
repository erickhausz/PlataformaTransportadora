-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "autoApproveCategories" "TransactionCategory"[] DEFAULT ARRAY['SCALE_FEES', 'TOLLS']::"TransactionCategory"[],
ADD COLUMN     "autoApproveMaxAmount" DECIMAL(10,2) NOT NULL DEFAULT 50,
ADD COLUMN     "autoApproveSmallExpenses" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "DriverExpense" ADD COLUMN     "autoApproved" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Route" ADD COLUMN     "lastKnownLocation" JSONB,
ADD COLUMN     "lastLocationUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "trackingEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "trackingShowPod" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trackingToken" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "autoApproved" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "Route_trackingToken_key" ON "Route"("trackingToken");
