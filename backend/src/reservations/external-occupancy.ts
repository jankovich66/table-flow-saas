import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { restartArrivalWindow } from './arrival-window';
import { addMinutes } from './reservation-rules';

/** Posle ovoliko tišine gosti vide da podatak sa kase možda kasni. */
export const POS_SILENCE_MINUTES = 3;

/** Kasa se javila dovoljno skoro da njen poslednji spisak važi. */
export function isPosFresh(lastSyncAt: Date | null, now = new Date()): boolean {
  return !!lastSyncAt && lastSyncAt >= addMinutes(now, -POS_SILENCE_MINUTES);
}

/**
 * Spisak iz kase, promena režima i poništavanje ključa idu jedno po jedno.
 * Uzima se pre stolova i lokala, da se radnje ne zaključaju međusobno.
 */
export async function lockExternalPos(
  tx: Prisma.TransactionClient,
  restaurantId: string,
): Promise<void> {
  const name = `external-pos:${restaurantId}`;
  await tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))`;
}

/** Oslobađa sve stolove spoljne kase; vraća njihove ID-eve za obaveštenja. */
export async function releaseExternalTables(
  tx: Prisma.TransactionClient,
  restaurantId: string,
): Promise<string[]> {
  const tables = await tx.$queryRaw<{ id: string }[]>`
    SELECT t."id" FROM "RestaurantTable" t
    JOIN "ExternalTableOccupancy" o ON o."tableId" = t."id"
    WHERE t."restaurantId" = ${restaurantId}::uuid
    ORDER BY t."id" FOR UPDATE OF t`;
  const ids = tables.map(({ id }) => id);
  await tx.externalTableOccupancy.deleteMany({
    where: { tableId: { in: ids } },
  });
  for (const id of ids) {
    await restartArrivalWindow(tx, id);
  }
  return ids;
}

/**
 * Konobar završava boravak u panelu. Dok kasa javlja da je sto otvoren, zatvara
 * se tamo; ako kasa ćuti, važi reč konobara.
 */
export async function leaveExternalTable(
  tx: Prisma.TransactionClient,
  tableId: string,
): Promise<void> {
  const occupancy = await tx.externalTableOccupancy.findUnique({
    where: { tableId },
    select: { restaurant: { select: { externalPosLastSyncAt: true } } },
  });
  if (!occupancy) return;
  if (isPosFresh(occupancy.restaurant.externalPosLastSyncAt)) {
    throw new ConflictException(
      'Sto je otvoren u kasi lokala. Oslobodiće se kada ga tamo zatvoriš.',
    );
  }
  await tx.externalTableOccupancy.delete({ where: { tableId } });
}
