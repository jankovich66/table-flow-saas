import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { StaffUserDto } from '../auth/dto/auth.dto';
import type {
  Prisma,
  Reservation,
  TableOrderItem,
} from '../generated/prisma/client';
import {
  OrderStatus,
  ReservationStatus,
  UserRole,
} from '../generated/prisma/enums';
import { MenuService } from '../menu/menu.service';
import { PrismaService } from '../prisma/prisma.service';
import { restartArrivalWindow } from '../reservations/arrival-window';
import {
  addMinutes,
  BLOCKING_STATUSES,
  GUARD_MINUTES,
  OPEN_ORDER_BLOCK_MINUTES,
  SEATED_STATUSES,
} from '../reservations/reservation-rules';
import type { StaffReservationDto } from '../reservations/dto/staff-reservation.dto';
import { RestaurantsService } from '../restaurants/restaurants.service';
import {
  CloseOrderDto,
  OrderDto,
  PaymentDto,
  PosStateDto,
  SplitPayDto,
  SplitPayResultDto,
} from './dto/pos.dto';
import { returnAllStock } from './order-items.service';
import { lockOpenOrder, ORDER_FIELDS, toOrderDto } from './orders';
import { discounted, subtotalOf } from './pos-math';
import { PosTablesService } from './pos-tables.service';

/** Kasa učitava stanje jednom u minutu, pa rezervacije dobija malo ranije. */
const STATE_MARGIN_MINUTES = 5;

@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly restaurants: RestaurantsService,
    private readonly menu: MenuService,
    private readonly tables: PosTablesService,
  ) {}

  async getState({
    id: restaurantId,
    slug,
  }: StaffUserDto['restaurant']): Promise<PosStateDto> {
    const now = new Date();
    // Prvo mapa: ona usput oslobađa istekla zaključavanja.
    const { zones, fixtures, tables } = await this.restaurants.getAvailability(
      slug,
      {
        dateTime: now.toISOString(),
        durationMinutes: OPEN_ORDER_BLOCK_MINUTES,
      },
    );
    const [orders, menu, reservations, upcoming] = await Promise.all([
      this.prisma.tableOrder.findMany({
        where: { restaurantId, status: OrderStatus.OPEN },
        select: ORDER_FIELDS,
        orderBy: { openedAt: 'asc' },
      }),
      this.menu.get(restaurantId),
      this.prisma.reservation.findMany({
        where: {
          restaurantId,
          status: { in: BLOCKING_STATUSES },
          OR: [
            {
              endTime: { gt: now },
              startTime: { lt: addMinutes(now, OPEN_ORDER_BLOCK_MINUTES) },
            },
            // Gost sa računom koji je ostao duže od predviđenog.
            { orders: { some: { status: OrderStatus.OPEN } } },
          ],
        },
        include: { table: { select: { tableNumber: true } } },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.reservation.findMany({
        where: {
          restaurantId,
          status: ReservationStatus.CONFIRMED,
          endTime: { gt: now },
          startTime: {
            lt: addMinutes(now, GUARD_MINUTES + STATE_MARGIN_MINUTES),
          },
        },
        include: { table: { select: { tableNumber: true } } },
        orderBy: { startTime: 'asc' },
      }),
    ]);
    return {
      zones,
      fixtures,
      tables,
      orders: orders.map(toOrderDto),
      menu,
      reservations: reservations.map(toStaffReservation),
      upcoming: upcoming.map(toStaffReservation),
    };
  }

  async close(
    restaurantId: string,
    userId: string,
    orderId: string,
    { paymentMethod, discountPercent = 0, expectedTotalRsd }: CloseOrderDto,
  ): Promise<OrderDto> {
    const { order, freed } = await this.prisma.$transaction(async (tx) => {
      await lockOpenOrder(tx, restaurantId, orderId);
      const lines = await tx.tableOrderItem.findMany({ where: { orderId } });
      if (lines.length === 0) {
        throw new ConflictException(
          'Račun je prazan. Dodaj stavke ili ga poništi.',
        );
      }
      const subtotalRsd = subtotalOf(lines);
      const totalRsd = discounted(subtotalRsd, discountPercent);
      if (expectedTotalRsd !== undefined && expectedTotalRsd !== totalRsd) {
        throw orderChanged();
      }
      return payWhole(tx, orderId, subtotalRsd, {
        paymentMethod,
        discountPercent,
        userId,
      });
    });
    await this.notifyAll(freed, 'COMPLETED');
    return toOrderDto(order);
  }

  /** Jedan gost plaća svoj deo; ostatak ostaje na otvorenom računu stola. */
  async splitPay(
    restaurantId: string,
    userId: string,
    orderId: string,
    {
      items,
      paymentMethod,
      discountPercent = 0,
      expectedOrderTotalRsd,
    }: SplitPayDto,
  ): Promise<SplitPayResultDto> {
    const payment = { paymentMethod, discountPercent, userId };
    const { paid, remaining, freed } = await this.prisma.$transaction(
      async (tx) => {
        await lockOpenOrder(tx, restaurantId, orderId);
        const { items: lines, ...order } =
          await tx.tableOrder.findUniqueOrThrow({
            where: { id: orderId },
            include: { items: true },
          });
        if (
          expectedOrderTotalRsd !== undefined &&
          expectedOrderTotalRsd !== subtotalOf(lines)
        ) {
          throw orderChanged();
        }
        const parts = items.map(({ orderItemId, quantity }) => {
          const line = lines.find(({ id }) => id === orderItemId);
          if (!line || line.quantity < quantity) {
            throw orderChanged();
          }
          return { line, quantity };
        });
        const subtotalRsd = subtotalOf(
          parts.map(({ line: { unitPriceRsd }, quantity }) => ({
            unitPriceRsd,
            quantity,
          })),
        );
        const all =
          parts.length === lines.length &&
          parts.every(({ line, quantity }) => line.quantity === quantity);
        if (all) {
          // Bez novog računa: prazan ostatak bi kvario broj i prosek računa.
          const { order: paid, freed } = await payWhole(
            tx,
            orderId,
            subtotalRsd,
            payment,
          );
          return { paid, remaining: null, freed };
        }

        const { id: splitId } = await tx.tableOrder.create({
          data: {
            restaurantId,
            tableId: order.tableId,
            reservationId: order.reservationId,
            openedByUserId: order.openedByUserId,
            openedAt: order.openedAt,
            note: order.note,
            splitFromOrderId: orderId,
            ...paidFields(subtotalRsd, payment),
          },
        });
        for (const { line, quantity } of parts) {
          await moveItem(tx, line, quantity, splitId);
        }
        const remaining = await tx.tableOrder.update({
          where: { id: orderId },
          data: { totalRsd: subtotalOf(lines) - subtotalRsd },
          select: ORDER_FIELDS,
        });
        const paid = await tx.tableOrder.findUniqueOrThrow({
          where: { id: splitId },
          select: ORDER_FIELDS,
        });
        return { paid, remaining, freed: [] };
      },
    );
    await this.notifyAll(freed, 'COMPLETED');
    return {
      paid: toOrderDto(paid),
      remaining: remaining && toOrderDto(remaining),
    };
  }

  /** Greškom otvoren račun; sa stavkama ga poništava samo administrator. */
  async cancel(
    restaurantId: string,
    { id: userId, role }: Pick<StaffUserDto, 'id' | 'role'>,
    orderId: string,
  ): Promise<OrderDto> {
    const { order, freed, reason } = await this.prisma.$transaction(
      async (tx) => {
        await lockOpenOrder(tx, restaurantId, orderId);
        const items = await tx.tableOrderItem.count({ where: { orderId } });
        if (items > 0 && role !== UserRole.ADMIN) {
          throw new ForbiddenException(
            'Račun sa stavkama može da poništi samo administrator',
          );
        }
        await returnAllStock(tx, orderId);
        const { seatedByPos, ...order } = await tx.tableOrder.update({
          where: { id: orderId },
          data: {
            status: OrderStatus.CANCELLED,
            closedByUserId: userId,
            closedAt: new Date(),
          },
          select: { ...ORDER_FIELDS, seatedByPos: true },
        });
        // Ako je neko za stolom već platio svoj deo, poseta je završena.
        const reason =
          (await tx.tableOrder.count({
            where: { splitFromOrderId: orderId },
          })) > 0
            ? ReservationStatus.COMPLETED
            : ReservationStatus.CANCELLED;
        // Gost koji je već sedeo ostaje za stolom i bez računa.
        const freed =
          order.reservationId && seatedByPos
            ? await tx.reservation.updateManyAndReturn({
                where: {
                  id: order.reservationId,
                  status: ReservationStatus.WALK_IN,
                },
                data: { status: reason },
              })
            : await tx.reservation.findMany({
                where: { orders: { some: { id: orderId } } },
              });
        await restartArrivalWindow(tx, order.tableId);
        return { order, freed, reason };
      },
    );
    await this.notifyAll(freed, reason);
    return toOrderDto(order);
  }

  private async notifyAll(
    reservations: Reservation[],
    reason: 'COMPLETED' | 'CANCELLED',
  ): Promise<void> {
    for (const reservation of reservations) {
      await this.tables.notifyUntilNow(reservation, reason);
    }
  }
}

type Payment = Required<PaymentDto> & { userId: string };

function paidFields(
  subtotalRsd: number,
  { paymentMethod, discountPercent, userId }: Payment,
) {
  return {
    status: OrderStatus.PAID,
    paymentMethod,
    discountPercent,
    totalRsd: discounted(subtotalRsd, discountPercent),
    closedByUserId: userId,
    closedAt: new Date(),
  };
}

/** Zatvara ceo račun i završava posetu gosta za stolom. */
async function payWhole(
  tx: Prisma.TransactionClient,
  orderId: string,
  subtotalRsd: number,
  payment: Payment,
) {
  const order = await tx.tableOrder.update({
    where: { id: orderId },
    data: paidFields(subtotalRsd, payment),
    select: ORDER_FIELDS,
  });
  const freed = order.reservationId
    ? await tx.reservation.updateManyAndReturn({
        where: { id: order.reservationId, status: { in: SEATED_STATUSES } },
        data: { status: ReservationStatus.COMPLETED },
      })
    : [];
  await restartArrivalWindow(tx, order.tableId);
  return { order, freed };
}

/** Prenosi količinu na drugi račun; zalihe su već skinute i ne diraju se. */
async function moveItem(
  tx: Prisma.TransactionClient,
  line: TableOrderItem,
  quantity: number,
  orderId: string,
): Promise<void> {
  if (quantity === line.quantity) {
    await tx.tableOrderItem.update({
      where: { id: line.id },
      data: { orderId },
    });
    return;
  }
  const { id, ...copy } = line;
  const stockDeducted = Math.min(quantity, line.stockDeducted);
  await tx.tableOrderItem.update({
    where: { id },
    data: {
      quantity: line.quantity - quantity,
      stockDeducted: line.stockDeducted - stockDeducted,
    },
  });
  await tx.tableOrderItem.create({
    data: { ...copy, orderId, quantity, stockDeducted },
  });
}

function orderChanged(): ConflictException {
  return new ConflictException(
    'Račun je u međuvremenu promenjen. Proveri stavke i naplati ponovo.',
  );
}

function toStaffReservation({
  table,
  ...reservation
}: Reservation & { table: { tableNumber: number } }): StaffReservationDto {
  return { ...reservation, tableNumber: table.tableNumber };
}
