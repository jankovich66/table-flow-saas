import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { OrderStatus } from '../generated/prisma/enums';
import { OrderDto } from './dto/pos.dto';

export const ORDER_FIELDS = {
  id: true,
  tableId: true,
  reservationId: true,
  status: true,
  paymentMethod: true,
  discountPercent: true,
  totalRsd: true,
  note: true,
  openedAt: true,
  closedAt: true,
  table: { select: { tableNumber: true } },
  openedBy: { select: { name: true } },
  closedBy: { select: { name: true } },
  items: {
    select: {
      id: true,
      menuItemId: true,
      itemNameSnapshot: true,
      unitPriceRsd: true,
      quantity: true,
      note: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.TableOrderSelect;

type OrderRow = Prisma.TableOrderGetPayload<{ select: typeof ORDER_FIELDS }>;

export function toOrderDto({
  table,
  openedBy,
  closedBy,
  ...order
}: OrderRow): OrderDto {
  return {
    ...order,
    tableNumber: table.tableNumber,
    openedBy: openedBy.name,
    closedBy: closedBy?.name ?? null,
  };
}

/** Zaključava otvoren račun, pa izmene istog računa idu jedna po jedna. */
export async function lockOpenOrder(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  orderId: string,
): Promise<void> {
  const [order] = await tx.$queryRaw<{ status: OrderStatus }[]>`
    SELECT "status" FROM "TableOrder"
    WHERE "id" = ${orderId}::uuid AND "restaurantId" = ${restaurantId}::uuid
    FOR UPDATE`;
  if (!order) {
    throw new NotFoundException('Račun ne postoji u ovom lokalu');
  }
  if (order.status !== OrderStatus.OPEN) {
    throw new ConflictException(
      order.status === OrderStatus.PAID
        ? 'Račun je već naplaćen'
        : 'Račun je poništen',
    );
  }
}
