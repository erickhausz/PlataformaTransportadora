-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'DISPATCHER', 'VIEWER');

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('EN_US', 'PT_BR');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'IN_SHOP', 'SOLD');

-- CreateEnum
CREATE TYPE "TrailerType" AS ENUM ('DRY_VAN', 'REEFER', 'FLATBED', 'STEP_DECK', 'CHASSIS_CONTAINER', 'TANKER', 'CONESTOGA', 'OTHER');

-- CreateEnum
CREATE TYPE "DriverType" AS ENUM ('COMPANY_DRIVER', 'OWNER_OPERATOR');

-- CreateEnum
CREATE TYPE "DriverPayModel" AS ENUM ('PER_MILE', 'PERCENT_OF_GROSS', 'FLAT_PER_DAY', 'FLAT_PER_TRIP');

-- CreateEnum
CREATE TYPE "FixedCostAllocation" AS ENUM ('PER_DAY', 'PER_MILE');

-- CreateEnum
CREATE TYPE "RouteStatus" AS ENUM ('DRAFT', 'BOOKED', 'IN_TRANSIT', 'DELIVERED', 'INVOICED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ViabilityLevel" AS ENUM ('GREEN', 'YELLOW', 'RED');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('PROJECTED', 'CONFIRMED', 'VOID');

-- CreateEnum
CREATE TYPE "PaymentChannel" AS ENUM ('DIRECT', 'FACTORING', 'CARD', 'ACH', 'CHECK', 'CASH', 'OTHER');

-- CreateEnum
CREATE TYPE "TransactionCategory" AS ENUM ('FREIGHT_REVENUE', 'LUMPER_REIMBURSEMENT', 'DETENTION_REVENUE', 'TONU_REVENUE', 'FUEL_SURCHARGE', 'OTHER_INCOME', 'FUEL', 'DRIVER_PAYROLL', 'TOLLS', 'PORT_TERMINAL_FEES', 'LUMPER_FEES', 'DETENTION_LAYOVER', 'ESCORT_PERMITS', 'DISPATCH_FEES', 'FACTORING_FEES', 'REPAIRS_MAINTENANCE', 'TIRES', 'INSURANCE', 'EQUIPMENT_PAYMENT', 'TRAILER_RENTAL', 'ELD_TELEMATICS', 'LICENSES_PERMITS', 'TAXES_IFTA_2290', 'ADMINISTRATIVE', 'OTHER_EXPENSE');

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "usdotNumber" TEXT,
    "mcNumber" TEXT,
    "fixedCostAllocation" "FixedCostAllocation" NOT NULL DEFAULT 'PER_DAY',
    "operatingDaysPerMonth" INTEGER NOT NULL DEFAULT 22,
    "expectedMilesPerMonth" INTEGER NOT NULL DEFAULT 10000,
    "avgMilesPerDay" INTEGER NOT NULL DEFAULT 550,
    "greenMarginPct" DECIMAL(5,2) NOT NULL DEFAULT 15,
    "yellowMarginPct" DECIMAL(5,2) NOT NULL DEFAULT 5,
    "defaultDispatchPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "defaultFactoringPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'ADMIN',
    "locale" "Locale" NOT NULL DEFAULT 'EN_US',
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Truck" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "unitNumber" TEXT NOT NULL,
    "vin" TEXT,
    "plate" TEXT,
    "plateState" CHAR(2),
    "year" INTEGER,
    "make" TEXT,
    "model" TEXT,
    "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "odometer" INTEGER,
    "mpg" DECIMAL(5,2) NOT NULL,
    "truckPaymentMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "primaryInsuranceMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cargoInsuranceMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "eldMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "irpMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "ucrMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "hvut2290Monthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "otherFixedMonthly" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "maintenanceReservePerMile" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Truck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trailer" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "unitNumber" TEXT NOT NULL,
    "type" "TrailerType" NOT NULL,
    "vin" TEXT,
    "plate" TEXT,
    "plateState" CHAR(2),
    "year" INTEGER,
    "make" TEXT,
    "lengthFt" INTEGER,
    "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "monthlyPayment" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "reeferGallonsPerHour" DECIMAL(5,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trailer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "type" "DriverType" NOT NULL,
    "cdlNumber" TEXT,
    "cdlState" CHAR(2),
    "cdlExpiresAt" DATE,
    "medicalExpiresAt" DATE,
    "hiredAt" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "defaultTruckId" TEXT,
    "payModel" "DriverPayModel" NOT NULL,
    "payPerLoadedMile" DECIMAL(6,4),
    "payPerEmptyMile" DECIMAL(6,4),
    "payPercentOfGross" DECIMAL(5,2),
    "payFlatAmount" DECIMAL(10,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DieselPrice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "pricePerGallon" DECIMAL(6,3) NOT NULL,
    "region" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DieselPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Route" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "truckId" TEXT NOT NULL,
    "trailerId" TEXT,
    "driverId" TEXT,
    "createdById" TEXT,
    "status" "RouteStatus" NOT NULL DEFAULT 'DRAFT',
    "loadNumber" TEXT,
    "brokerName" TEXT,
    "originCity" TEXT NOT NULL,
    "originState" CHAR(2) NOT NULL,
    "destCity" TEXT NOT NULL,
    "destState" CHAR(2) NOT NULL,
    "pickupDate" TIMESTAMP(3),
    "deliveryDate" TIMESTAMP(3),
    "estimatedDays" DECIMAL(5,2) NOT NULL,
    "loadedMiles" INTEGER NOT NULL,
    "deadheadMiles" INTEGER NOT NULL DEFAULT 0,
    "grossRate" DECIMAL(10,2) NOT NULL,
    "dieselPricePerGallon" DECIMAL(6,3) NOT NULL,
    "mpgSnapshot" DECIMAL(5,2) NOT NULL,
    "reeferHours" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "tolls" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "portFees" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lumperFees" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "detentionLayover" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "escortPermits" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "otherCosts" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "dispatchFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "factoringFeePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "fuelGallons" DECIMAL(10,2) NOT NULL,
    "fuelCost" DECIMAL(10,2) NOT NULL,
    "reeferFuelCost" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "driverPay" DECIMAL(10,2) NOT NULL,
    "maintenanceCost" DECIMAL(10,2) NOT NULL,
    "fixedCostShare" DECIMAL(10,2) NOT NULL,
    "dispatchFee" DECIMAL(10,2) NOT NULL,
    "factoringFee" DECIMAL(10,2) NOT NULL,
    "totalCost" DECIMAL(10,2) NOT NULL,
    "netProfit" DECIMAL(10,2) NOT NULL,
    "marginPct" DECIMAL(7,2) NOT NULL,
    "grossRpm" DECIMAL(8,4) NOT NULL,
    "realRpm" DECIMAL(8,4) NOT NULL,
    "cpm" DECIMAL(8,4) NOT NULL,
    "viability" "ViabilityLevel" NOT NULL,
    "notes" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Route_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "type" "TransactionType" NOT NULL,
    "category" "TransactionCategory" NOT NULL,
    "status" "TransactionStatus" NOT NULL DEFAULT 'CONFIRMED',
    "date" DATE NOT NULL,
    "paidAt" DATE,
    "amount" DECIMAL(12,2) NOT NULL,
    "description" TEXT NOT NULL,
    "vendor" TEXT,
    "reference" TEXT,
    "channel" "PaymentChannel",
    "truckId" TEXT,
    "trailerId" TEXT,
    "driverId" TEXT,
    "routeId" TEXT,
    "createdById" TEXT,
    "recurringId" TEXT,
    "gallons" DECIMAL(10,3),
    "fuelState" CHAR(2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringExpense" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "category" "TransactionCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "dayOfMonth" INTEGER NOT NULL DEFAULT 1,
    "vendor" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "truckId" TEXT,
    "trailerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecurringExpense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_companyId_idx" ON "User"("companyId");

-- CreateIndex
CREATE INDEX "Truck_companyId_status_idx" ON "Truck"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Truck_companyId_unitNumber_key" ON "Truck"("companyId", "unitNumber");

-- CreateIndex
CREATE INDEX "Trailer_companyId_status_idx" ON "Trailer"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Trailer_companyId_unitNumber_key" ON "Trailer"("companyId", "unitNumber");

-- CreateIndex
CREATE INDEX "Driver_companyId_active_idx" ON "Driver"("companyId", "active");

-- CreateIndex
CREATE INDEX "DieselPrice_companyId_effectiveDate_idx" ON "DieselPrice"("companyId", "effectiveDate" DESC);

-- CreateIndex
CREATE INDEX "Route_companyId_status_pickupDate_idx" ON "Route"("companyId", "status", "pickupDate");

-- CreateIndex
CREATE INDEX "Route_companyId_truckId_pickupDate_idx" ON "Route"("companyId", "truckId", "pickupDate");

-- CreateIndex
CREATE INDEX "Route_driverId_idx" ON "Route"("driverId");

-- CreateIndex
CREATE INDEX "Transaction_companyId_date_idx" ON "Transaction"("companyId", "date");

-- CreateIndex
CREATE INDEX "Transaction_companyId_truckId_date_idx" ON "Transaction"("companyId", "truckId", "date");

-- CreateIndex
CREATE INDEX "Transaction_companyId_type_category_date_idx" ON "Transaction"("companyId", "type", "category", "date");

-- CreateIndex
CREATE INDEX "Transaction_routeId_idx" ON "Transaction"("routeId");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_recurringId_date_key" ON "Transaction"("recurringId", "date");

-- CreateIndex
CREATE INDEX "RecurringExpense_companyId_active_idx" ON "RecurringExpense"("companyId", "active");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Truck" ADD CONSTRAINT "Truck_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trailer" ADD CONSTRAINT "Trailer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_defaultTruckId_fkey" FOREIGN KEY ("defaultTruckId") REFERENCES "Truck"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DieselPrice" ADD CONSTRAINT "DieselPrice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Route" ADD CONSTRAINT "Route_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "Route"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "RecurringExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpense" ADD CONSTRAINT "RecurringExpense_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpense" ADD CONSTRAINT "RecurringExpense_truckId_fkey" FOREIGN KEY ("truckId") REFERENCES "Truck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpense" ADD CONSTRAINT "RecurringExpense_trailerId_fkey" FOREIGN KEY ("trailerId") REFERENCES "Trailer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
