import type { Prisma } from '../generated/prisma/client';
import { ReservationStatus } from '../generated/prisma/enums';
import { addMinutes } from './reservation-rules';

/** Do kada se sto čuva gostu koji kasni; null znači do kraja termina. */
export function arrivalDeadlineOf(
  reservation: {
    startTime: Date;
    endTime: Date;
    arrivalDeadline: Date | null;
  },
  graceMinutes: number | null,
): Date | null {
  if (graceMinutes === null) {
    return null;
  }
  const { startTime, endTime, arrivalDeadline } = reservation;
  const deadline = arrivalDeadline ?? addMinutes(startTime, graceMinutes);
  return deadline < endTime ? deadline : endTime;
}

/**
 * Sto je bio zauzet kada je termin počeo, pa gost koji čeka dobija ceo rok
 * ispočetka. Zove se u istoj transakciji u kojoj račun napušta sto.
 */
export async function restartArrivalWindow(
  tx: Prisma.TransactionClient,
  tableId: string,
): Promise<void> {
  const now = new Date();
  const waiting = await tx.reservation.findMany({
    where: {
      tableId,
      status: ReservationStatus.CONFIRMED,
      startTime: { lte: now },
      endTime: { gt: now },
    },
    select: {
      id: true,
      restaurant: { select: { noShowGraceMinutes: true } },
    },
  });
  for (const { id, restaurant } of waiting) {
    await tx.reservation.updateMany({
      where: { id, status: ReservationStatus.CONFIRMED },
      data: {
        arrivalDeadline: newArrivalDeadline(now, restaurant.noShowGraceMinutes),
      },
    });
  }
}

export function newArrivalDeadline(
  now: Date,
  graceMinutes: number | null,
): Date | null {
  return graceMinutes === null ? null : addMinutes(now, graceMinutes);
}
