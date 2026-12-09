-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "dueDate" DATE;

-- CreateIndex
CREATE INDEX "Transaction_companyId_paidAt_dueDate_idx" ON "Transaction"("companyId", "paidAt", "dueDate");

