-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransactionCategory" ADD VALUE 'PARTS_SUPPLIES';
ALTER TYPE "TransactionCategory" ADD VALUE 'SCALE_FEES';
ALTER TYPE "TransactionCategory" ADD VALUE 'MEALS_PER_DIEM';

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "pricePerGallon" DECIMAL(6,3),
ADD COLUMN     "receiptMime" TEXT,
ADD COLUMN     "receiptName" TEXT,
ADD COLUMN     "receiptPath" TEXT,
ADD COLUMN     "receiptScan" JSONB;

