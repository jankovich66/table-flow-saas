-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "defaultReservationDurationMinutes" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "lastSeatingTime" VARCHAR(5);


-- Isti opseg koji API prihvata za trajanje jedne rezervacije.
ALTER TABLE "Restaurant" ADD CONSTRAINT "restaurant_duration_range"
  CHECK ("defaultReservationDurationMinutes" BETWEEN 15 AND 480);
