-- DropIndex
DROP INDEX "FloorZone_restaurantId_name_key";

-- DropIndex
DROP INDEX "RestaurantTable_restaurantId_tableNumber_key";

-- AlterTable
ALTER TABLE "FloorZone" ADD COLUMN     "archivedAt" TIMESTAMPTZ(3),
ADD COLUMN     "layoutVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "RestaurantTable" ADD COLUMN     "archivedAt" TIMESTAMPTZ(3);

-- CreateIndex
CREATE UNIQUE INDEX "FloorZone_restaurantId_name_key" ON "FloorZone"("restaurantId", "name") WHERE ("archivedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_restaurantId_tableNumber_key" ON "RestaurantTable"("restaurantId", "tableNumber") WHERE ("archivedAt" IS NULL);

