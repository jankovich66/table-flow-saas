-- CreateEnum
CREATE TYPE "VenueType" AS ENUM ('RESTAURANT', 'CAFE');

-- CreateEnum
CREATE TYPE "BookingMode" AS ENUM ('RESERVATIONS_AND_LIVE', 'LIVE_ONLY');

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "bookingMode" "BookingMode" NOT NULL DEFAULT 'RESERVATIONS_AND_LIVE',
ADD COLUMN     "venueType" "VenueType" NOT NULL DEFAULT 'RESTAURANT';

