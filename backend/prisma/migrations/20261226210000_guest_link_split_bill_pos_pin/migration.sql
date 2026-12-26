-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN     "manageToken" TEXT;

-- AlterTable
ALTER TABLE "TableOrder" ADD COLUMN     "splitFromOrderId" UUID;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "posPinHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_manageToken_key" ON "Reservation"("manageToken");

-- CreateIndex
CREATE INDEX "TableOrder_splitFromOrderId_idx" ON "TableOrder"("splitFromOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "User_restaurantId_posPinHash_key" ON "User"("restaurantId", "posPinHash");

-- AddForeignKey
ALTER TABLE "TableOrder" ADD CONSTRAINT "TableOrder_splitFromOrderId_fkey" FOREIGN KEY ("splitFromOrderId") REFERENCES "TableOrder"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

