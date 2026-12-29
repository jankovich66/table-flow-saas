-- CreateEnum
CREATE TYPE "CheckInMethod" AS ENUM ('STAFF', 'QR');

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN     "arrivalDeadline" TIMESTAMPTZ(3),
ADD COLUMN     "checkInMethod" "CheckInMethod",
ADD COLUMN     "checkedInAt" TIMESTAMPTZ(3),
ADD COLUMN     "code" VARCHAR(4);

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "noShowGraceMinutes" INTEGER DEFAULT 15,
ADD COLUMN     "qrCheckInEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "RestaurantTable" ADD COLUMN     "qrToken" VARCHAR(32) NOT NULL DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text);

-- CreateIndex
CREATE UNIQUE INDEX "reservation_active_code" ON "Reservation"("restaurantId", "code") WHERE (status = ANY (ARRAY['CONFIRMED'::"ReservationStatus", 'SEATED'::"ReservationStatus"]));

-- CreateIndex
CREATE UNIQUE INDEX "RestaurantTable_qrToken_key" ON "RestaurantTable"("qrToken");



-- Ručno dodato: isti opseg koji prihvata API.
ALTER TABLE "Restaurant" ADD CONSTRAINT "restaurant_no_show_grace_range"
  CHECK ("noShowGraceMinutes" BETWEEN 5 AND 120);

-- Kod dobijaju samo potvrđene rezervacije koje tek predstoje. Automatski No-Show
-- obrađuje samo rezervacije sa kodom, pa starije ostaju onakve kakve jesu.
WITH codes AS (
  SELECT c::text AS code, row_number() OVER (ORDER BY random()) AS rank
  FROM generate_series(1000, 9999) c
  WHERE c::text !~ '^(.)\1{3}$' AND c::text !~ '^(..)\1$'
    AND strpos('0123456789', c::text) = 0 AND strpos('9876543210', c::text) = 0
), upcoming AS (
  SELECT "id", row_number() OVER (PARTITION BY "restaurantId" ORDER BY "id") AS rank
  FROM "Reservation"
  WHERE "status" = 'CONFIRMED' AND "startTime" > now()
)
UPDATE "Reservation" r SET "code" = codes.code
FROM upcoming JOIN codes USING (rank)
WHERE r."id" = upcoming."id";
