import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export interface LockedTable {
  id: string;
  capacity: number;
}

/** Zaključava stolove stalnim redosledom, kao i ostale izmene zauzeća. */
export async function lockTables(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  ids: string[],
): Promise<LockedTable[]> {
  const tables: LockedTable[] = [];
  for (const id of [...ids].sort()) {
    const [table] = await tx.$queryRaw<LockedTable[]>`
      SELECT "id", "capacity" FROM "RestaurantTable"
      WHERE "id" = ${id}::uuid AND "restaurantId" = ${restaurantId}::uuid
        AND "archivedAt" IS NULL
      FOR UPDATE`;
    if (!table) {
      throw new NotFoundException('Sto ne postoji u ovom lokalu');
    }
    tables.push(table);
  }
  return tables;
}
