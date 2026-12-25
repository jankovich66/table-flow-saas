import { BadRequestException } from '@nestjs/common';
import {
  allowsAnyReservation,
  OpeningHours,
} from '../reservations/opening-hours';

/** Bez ovoga bi lokal mogao da ostane bez ijednog termina. */
export function assertUsableHours(
  hours: OpeningHours,
  durationMinutes: number,
): void {
  if (!allowsAnyReservation(hours, durationMinutes)) {
    throw new BadRequestException(
      'Trajanje rezervacije i poslednji prijem moraju da stanu u radno vreme',
    );
  }
}
