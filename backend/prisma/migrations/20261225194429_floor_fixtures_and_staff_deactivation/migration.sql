-- CreateEnum
CREATE TYPE "FixtureType" AS ENUM ('BAR', 'ENTRANCE', 'WALL', 'RESTROOM');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deactivatedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "FloorFixture" (
    "id" UUID NOT NULL,
    "zoneId" UUID NOT NULL,
    "type" "FixtureType" NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "rotation" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "FloorFixture_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FloorFixture_zoneId_idx" ON "FloorFixture"("zoneId");

-- AddForeignKey
ALTER TABLE "FloorFixture" ADD CONSTRAINT "FloorFixture_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "FloorZone"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Sto na kome gost već sedi (SEATED) ne sme ponovo da se rezerviše.
ALTER TABLE "Reservation"
  DROP CONSTRAINT "reservation_no_overlap",
  ADD CONSTRAINT "reservation_no_overlap" EXCLUDE USING gist (
    "tableId" WITH =,
    tstzrange("startTime", "endTime", '[)') WITH &&
  ) WHERE ("status" IN ('HELD', 'CONFIRMED', 'SEATED', 'WALK_IN'));
