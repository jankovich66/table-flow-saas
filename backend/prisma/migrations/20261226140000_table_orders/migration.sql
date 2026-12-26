-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('OPEN', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'OTHER');

-- CreateTable
CREATE TABLE "TableOrder" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "reservationId" UUID,
    "openedByUserId" UUID NOT NULL,
    "closedByUserId" UUID,
    "status" "OrderStatus" NOT NULL DEFAULT 'OPEN',
    "paymentMethod" "PaymentMethod",
    "discountPercent" INTEGER NOT NULL DEFAULT 0,
    "totalRsd" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "seatedByPos" BOOLEAN NOT NULL DEFAULT false,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TableOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TableOrderItem" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "menuItemId" UUID NOT NULL,
    "itemNameSnapshot" TEXT NOT NULL,
    "unitPriceRsd" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "stockDeducted" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TableOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TableOrder_restaurantId_status_openedAt_idx" ON "TableOrder"("restaurantId", "status", "openedAt");

-- CreateIndex
CREATE INDEX "TableOrder_reservationId_idx" ON "TableOrder"("reservationId");

-- CreateIndex
CREATE UNIQUE INDEX "TableOrder_tableId_key" ON "TableOrder"("tableId") WHERE ("closedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "TableOrder_id_restaurantId_key" ON "TableOrder"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "TableOrderItem_orderId_idx" ON "TableOrderItem"("orderId");

-- CreateIndex
CREATE INDEX "TableOrderItem_menuItemId_idx" ON "TableOrderItem"("menuItemId");

-- CreateIndex
CREATE UNIQUE INDEX "MenuItem_id_restaurantId_key" ON "MenuItem"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_id_restaurantId_key" ON "RestaurantTable"("id", "restaurantId");

-- AddForeignKey
ALTER TABLE "TableOrder" ADD CONSTRAINT "TableOrder_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableOrder" ADD CONSTRAINT "TableOrder_tableId_restaurantId_fkey" FOREIGN KEY ("tableId", "restaurantId") REFERENCES "RestaurantTable"("id", "restaurantId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "TableOrder" ADD CONSTRAINT "TableOrder_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "TableOrder" ADD CONSTRAINT "TableOrder_openedByUserId_fkey" FOREIGN KEY ("openedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableOrder" ADD CONSTRAINT "TableOrder_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TableOrderItem" ADD CONSTRAINT "TableOrderItem_orderId_restaurantId_fkey" FOREIGN KEY ("orderId", "restaurantId") REFERENCES "TableOrder"("id", "restaurantId") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "TableOrderItem" ADD CONSTRAINT "TableOrderItem_menuItemId_restaurantId_fkey" FOREIGN KEY ("menuItemId", "restaurantId") REFERENCES "MenuItem"("id", "restaurantId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Prisma šema ne ume da izrazi CHECK ograničenja
ALTER TABLE "TableOrder"
  ADD CONSTRAINT "table_order_amounts_valid" CHECK (
    "totalRsd" >= 0 AND "discountPercent" BETWEEN 0 AND 100
  ),
  ADD CONSTRAINT "table_order_status_valid" CHECK (
    CASE "status"
      WHEN 'OPEN' THEN "closedAt" IS NULL AND "closedByUserId" IS NULL AND "paymentMethod" IS NULL
      WHEN 'PAID' THEN "closedAt" IS NOT NULL AND "closedByUserId" IS NOT NULL AND "paymentMethod" IS NOT NULL
      ELSE "closedAt" IS NOT NULL AND "closedByUserId" IS NOT NULL AND "paymentMethod" IS NULL
    END
  );
ALTER TABLE "TableOrderItem"
  ADD CONSTRAINT "table_order_item_valid" CHECK (
    "unitPriceRsd" >= 0 AND "quantity" >= 1 AND "stockDeducted" BETWEEN 0 AND "quantity"
  );
