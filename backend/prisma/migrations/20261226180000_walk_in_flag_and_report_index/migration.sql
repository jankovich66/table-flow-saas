-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN     "isWalkIn" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "TableOrder_restaurantId_closedAt_idx" ON "TableOrder"("restaurantId", "closedAt");


-- Stari zapisi: završen boravak bez telefona nije bio rezervacija, jer je
-- telefon obavezan pri potvrdi. Za njih je ovo procena.
UPDATE "Reservation" r SET "isWalkIn" = true
WHERE r."status" = 'WALK_IN'
   OR (r."status" = 'COMPLETED' AND r."guestPhone" IS NULL)
   OR EXISTS (
     SELECT 1 FROM "TableOrder" o
     WHERE o."reservationId" = r."id" AND o."seatedByPos"
   );
