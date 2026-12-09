-- AlterTable
ALTER TABLE "Route" ADD COLUMN     "currentCoords" JSONB,
ADD COLUMN     "currentLocation" TEXT,
ADD COLUMN     "deadheadDriveHours" DECIMAL(6,2),
ADD COLUMN     "destinationCoords" JSONB,
ADD COLUMN     "destinationLabel" TEXT,
ADD COLUMN     "estimatedDriveHours" DECIMAL(6,2),
ADD COLUMN     "originCoords" JSONB,
ADD COLUMN     "originLabel" TEXT,
ADD COLUMN     "routingProvider" TEXT,
ALTER COLUMN "loadedMiles" SET DATA TYPE DECIMAL(8,1),
ALTER COLUMN "deadheadMiles" SET DEFAULT 0,
ALTER COLUMN "deadheadMiles" SET DATA TYPE DECIMAL(8,1);

