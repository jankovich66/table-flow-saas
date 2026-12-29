-- CreateEnum
CREATE TYPE "PosMode" AS ENUM ('BUILT_IN', 'EXTERNAL');

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "externalPosKeyHash" VARCHAR(64),
ADD COLUMN     "externalPosLastSyncAt" TIMESTAMPTZ(3),
ADD COLUMN     "externalPosSequence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "externalPosSession" UUID,
ADD COLUMN     "posMode" "PosMode" NOT NULL DEFAULT 'BUILT_IN';

-- CreateTable
CREATE TABLE "ExternalTableOccupancy" (
    "tableId" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExternalTableOccupancy_pkey" PRIMARY KEY ("tableId")
);

-- CreateIndex
CREATE INDEX "ExternalTableOccupancy_restaurantId_idx" ON "ExternalTableOccupancy"("restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalTableOccupancy_tableId_restaurantId_key" ON "ExternalTableOccupancy"("tableId", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_externalPosKeyHash_key" ON "Restaurant"("externalPosKeyHash");

-- AddForeignKey
ALTER TABLE "ExternalTableOccupancy" ADD CONSTRAINT "ExternalTableOccupancy_tableId_restaurantId_fkey" FOREIGN KEY ("tableId", "restaurantId") REFERENCES "RestaurantTable"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalTableOccupancy" ADD CONSTRAINT "ExternalTableOccupancy_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
