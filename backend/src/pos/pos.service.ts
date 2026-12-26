import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { StaffUserDto } from '../auth/dto/auth.dto';
import type { Reservation } from '../generated/prisma/client';
import {
  OrderStatus,
  ReservationStatus,
  UserRole,
} from '../generated/prisma/enums';
import { MenuService } from '../menu/menu.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addMinutes,
  BLOCKING_STATUSES,
  GUARD_MINUTES,
  OPEN_ORDER_BLOCK_MINUTES,
  SEATED_STATUSES,
} from '../reservations/reservation-rules';
import type { StaffReservationDto } from '../reservations/dto/staff-reservation.dto';
import { RestaurantsService } from '../restaurants/restaurants.service';
import { CloseOrderDto, OrderDto, PosStateDto } from './dto/pos.dto';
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
      const totalRsd = discounted(subtotalOf(lines), discountPercent);
      if (expectedTotalRsd !== undefined && expectedTotalRsd !== totalRsd) {
        throw new ConflictException(
          'Račun je u međuvremenu promenjen. Proveri stavke i naplati ponovo.',
        );
      }
      const order = await tx.tableOrder.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.PAID,
          paymentMethod,
          discountPercent,
          totalRsd,
          closedByUserId: userId,
          closedAt: new Date(),
        },
        select: ORDER_FIELDS,
      });
      const freed = order.reservationId
        ? await tx.reservation.updateManyAndReturn({
            where: {
              id: order.reservationId,
              status: { in: SEATED_STATUSES },
            },
            data: { status: ReservationStatus.COMPLETED },
          })
        : [];
      return { order, freed };
    });
    await this.notifyAll(freed, 'COMPLETED');
    return toOrderDto(order);
  }

  /** Greškom otvoren račun; sa stavkama ga poništava samo administrator. */
  async cancel(
    restaurantId: string,
    { id: userId, role }: Pick<StaffUserDto, 'id' | 'role'>,
    orderId: string,
  ): Promise<OrderDto> {
    const { order, freed } = await this.prisma.$transaction(async (tx) => {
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
      // Gost koji je već sedeo ostaje za stolom i bez računa.
      const freed =
        order.reservationId && seatedByPos
          ? await tx.reservation.updateManyAndReturn({
              where: {
                id: order.reservationId,
                status: ReservationStatus.WALK_IN,
              },
              data: { status: ReservationStatus.CANCELLED },
            })
          : await tx.reservation.findMany({
              where: { orders: { some: { id: orderId } } },
            });
      return { order, freed };
    });
    await this.notifyAll(freed, 'CANCELLED');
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

function toStaffReservation({
  table,
  ...reservation
}: Reservation & { table: { tableNumber: number } }): StaffReservationDto {
  return { ...reservation, tableNumber: table.tableNumber };
}
