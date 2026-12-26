import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MenuItem, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AddOrderItemDto, OrderDto, UpdateOrderItemDto } from './dto/pos.dto';
import { lockOpenOrder, ORDER_FIELDS, toOrderDto } from './orders';
import { MAX_ORDER_TOTAL_RSD, subtotalOf } from './pos-math';

/** Stavke računa i zalihe koje one troše. */
@Injectable()
export class OrderItemsService {
  constructor(private readonly prisma: PrismaService) {}

  add(
    restaurantId: string,
    orderId: string,
    { menuItemId, quantity = 1, note = null }: AddOrderItemDto,
  ): Promise<OrderDto> {
    return this.change(restaurantId, orderId, async (tx) => {
      const menuItem = await takeStock(tx, restaurantId, menuItemId, quantity);
      const stockDeducted = menuItem.trackStock ? quantity : 0;
      // Stavka sa starom cenom ostaje zaseban red.
      const same =
        note === null
          ? await tx.tableOrderItem.findFirst({
              where: {
                orderId,
                menuItemId,
                note: null,
                unitPriceRsd: menuItem.priceRsd,
                itemNameSnapshot: menuItem.name,
              },
            })
          : null;
      if (same) {
        await tx.tableOrderItem.update({
          where: { id: same.id },
          data: {
            quantity: { increment: quantity },
            stockDeducted: { increment: stockDeducted },
          },
        });
        return;
      }
      await tx.tableOrderItem.create({
        data: {
          orderId,
          restaurantId,
          menuItemId,
          itemNameSnapshot: menuItem.name,
          unitPriceRsd: menuItem.priceRsd,
          quantity,
          stockDeducted,
          note,
        },
      });
    });
  }

  update(
    restaurantId: string,
    orderId: string,
    itemId: string,
    { quantity, note }: UpdateOrderItemDto,
  ): Promise<OrderDto> {
    return this.change(restaurantId, orderId, async (tx) => {
      const item = await findItem(tx, orderId, itemId);
      const more = (quantity ?? item.quantity) - item.quantity;
      let { stockDeducted } = item;
      if (more > 0) {
        const menuItem = await takeStock(
          tx,
          restaurantId,
          item.menuItemId,
          more,
        );
        stockDeducted += menuItem.trackStock ? more : 0;
      } else if (more < 0) {
        const returned = Math.min(-more, stockDeducted);
        await returnStock(tx, item.menuItemId, returned);
        stockDeducted -= returned;
      }
      await tx.tableOrderItem.update({
        where: { id: itemId },
        data: { quantity, note, stockDeducted },
      });
    });
  }

  remove(
    restaurantId: string,
    orderId: string,
    itemId: string,
  ): Promise<OrderDto> {
    return this.change(restaurantId, orderId, async (tx) => {
      const { menuItemId, stockDeducted } = await findItem(tx, orderId, itemId);
      await returnStock(tx, menuItemId, stockDeducted);
      await tx.tableOrderItem.delete({ where: { id: itemId } });
    });
  }

  /** Izmena stavki i novi zbir računa u istoj transakciji. */
  private change(
    restaurantId: string,
    orderId: string,
    apply: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<OrderDto> {
    return this.prisma.$transaction(async (tx) => {
      await lockOpenOrder(tx, restaurantId, orderId);
      await apply(tx);
      const lines = await tx.tableOrderItem.findMany({
        where: { orderId },
        select: { unitPriceRsd: true, quantity: true },
      });
      const totalRsd = subtotalOf(lines);
      if (totalRsd > MAX_ORDER_TOTAL_RSD) {
        throw new ConflictException('Iznos računa je prevelik');
      }
      return toOrderDto(
        await tx.tableOrder.update({
          where: { id: orderId },
          data: { totalRsd },
          select: ORDER_FIELDS,
        }),
      );
    });
  }
}

/** Vraća sve zalihe računa; stalan redosled da dva računa ne zapnu. */
export async function returnAllStock(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  const items = await tx.tableOrderItem.findMany({
    where: { orderId, stockDeducted: { gt: 0 } },
    orderBy: { menuItemId: 'asc' },
  });
  for (const { menuItemId, stockDeducted } of items) {
    await returnStock(tx, menuItemId, stockDeducted);
  }
}

async function findItem(
  tx: Prisma.TransactionClient,
  orderId: string,
  id: string,
) {
  const item = await tx.tableOrderItem.findFirst({ where: { id, orderId } });
  if (!item) {
    throw new NotFoundException('Stavka više nije na računu');
  }
  return item;
}

/** Zaključan artikal: dva računa ne mogu da uzmu isti poslednji komad. */
async function takeStock(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  id: string,
  quantity: number,
): Promise<MenuItem> {
  await tx.$queryRaw`
    SELECT "id" FROM "MenuItem"
    WHERE "id" = ${id}::uuid AND "restaurantId" = ${restaurantId}::uuid
    FOR UPDATE`;
  const item = await tx.menuItem.findFirst({ where: { id, restaurantId } });
  if (!item) {
    throw new NotFoundException('Artikal ne postoji u ovom lokalu');
  }
  if (item.archivedAt) {
    throw new ConflictException(`${item.name}: više nije u cenovniku`);
  }
  if (!item.isAvailable) {
    throw new ConflictException(`${item.name}: nema na stanju`);
  }
  if (item.trackStock) {
    const left = item.stockQuantity ?? 0;
    if (left < quantity) {
      throw new ConflictException(
        left === 0
          ? `${item.name}: nema na stanju`
          : `${item.name}: na stanju je još ${left}`,
      );
    }
    await tx.menuItem.update({
      where: { id },
      data: { stockQuantity: left - quantity },
    });
  }
  return item;
}

/** Ako se zalihe više ne prate, sačuvana količina se ne dira. */
async function returnStock(
  tx: Prisma.TransactionClient,
  id: string,
  quantity: number,
): Promise<void> {
  if (quantity === 0) return;
  await tx.menuItem.updateMany({
    where: { id, trackStock: true },
    data: { stockQuantity: { increment: quantity } },
  });
}
