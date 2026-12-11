-- AlterTable
ALTER TABLE "Driver" ADD COLUMN     "clearinghouseExpiresAt" DATE;

-- AlterTable
ALTER TABLE "Trailer" ADD COLUMN     "annualInspectionExpiresAt" DATE,
ADD COLUMN     "insuranceExpiresAt" DATE,
ADD COLUMN     "irpExpiresAt" DATE;

-- AlterTable
ALTER TABLE "Truck" ADD COLUMN     "annualInspectionExpiresAt" DATE,
ADD COLUMN     "iftaDecalExpiresAt" DATE,
ADD COLUMN     "insuranceExpiresAt" DATE,
ADD COLUMN     "irpExpiresAt" DATE;
