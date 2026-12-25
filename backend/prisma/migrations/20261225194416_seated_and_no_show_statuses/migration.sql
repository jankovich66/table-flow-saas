-- Posebna migracija: PostgreSQL ne dozvoljava upotrebu nove enum vrednosti
-- u istoj transakciji u kojoj je dodata.
ALTER TYPE "ReservationStatus" ADD VALUE 'SEATED' BEFORE 'WALK_IN';
ALTER TYPE "ReservationStatus" ADD VALUE 'NO_SHOW';
