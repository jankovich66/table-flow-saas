import { BadRequestException, Injectable } from '@nestjs/common';
import { addDays } from '../common/local-time';
import { Prisma } from '../generated/prisma/client';
import {
  OrderStatus,
  PaymentMethod,
  ReservationStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { businessDate, businessRange, dayStartsAt } from './business-day';
import {
  ItemSalesDto,
  PaymentTotalsDto,
  ReportDto,
  ReportQueryDto,
  ReservationCountsDto,
  StaffSalesDto,
} from './dto/report.dto';

const MAX_DAYS = 366;
const TOP_ITEMS = 10;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  get(restaurantId: string, query: ReportQueryDto): Promise<ReportDto> {
    // Jedan snimak baze: naplata usred izveštaja ne sme da razdvoji zbirove.
    return this.prisma.$transaction((tx) => build(tx, restaurantId, query), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
}

async function build(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  query: ReportQueryDto,
): Promise<ReportDto> {
  const hours = await tx.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { openingTime: true, closingTime: true },
  });
  const today = businessDate(new Date(), hours);
  const { from = query.to ?? today, to = query.from ?? today } = query;
  if (from > to) {
    throw new BadRequestException('Početak perioda je posle kraja');
  }
  if (addDays(from, MAX_DAYS) <= to) {
    throw new BadRequestException(`Period može imati najviše ${MAX_DAYS} dana`);
  }
  const { start, end } = businessRange(from, to, hours);
  const during = { gte: start, lt: end };

  const paid = await tx.tableOrder.groupBy({
    by: ['closedByUserId', 'paymentMethod'],
    where: { restaurantId, status: OrderStatus.PAID, closedAt: during },
    _sum: { totalRsd: true },
    _count: true,
  });
  const opened = await tx.tableOrder.groupBy({
    by: ['openedByUserId'],
    where: {
      restaurantId,
      status: { not: OrderStatus.CANCELLED },
      // Odvojen deo računa niko nije posebno otvorio.
      splitFromOrderId: null,
      openedAt: during,
    },
    _count: true,
  });
  const items = await tx.$queryRaw<ItemSalesDto[]>`
    SELECT
      i."menuItemId",
      (array_agg(i."itemNameSnapshot" ORDER BY i."createdAt" DESC))[1] AS "name",
      sum(i."quantity")::float8 AS "quantity",
      sum(i."quantity"::bigint * i."unitPriceRsd")::float8 AS "revenueRsd"
    FROM "TableOrderItem" i
    JOIN "TableOrder" o ON o."id" = i."orderId"
    WHERE o."restaurantId" = ${restaurantId}::uuid
      AND o."status" = 'PAID'
      AND o."closedAt" >= ${start} AND o."closedAt" < ${end}
    GROUP BY i."menuItemId"
    ORDER BY "quantity" DESC, "revenueRsd" DESC, i."menuItemId"`;
  const visits = await tx.reservation.groupBy({
    by: ['status', 'isWalkIn'],
    where: {
      restaurantId,
      startTime: during,
      // Zaključavanje koje gost nije potvrdio nema ime i nije rezervacija.
      NOT: { status: ReservationStatus.CANCELLED, guestName: null },
    },
    _count: true,
  });
  const unpaid = await tx.tableOrder.aggregate({
    where: { restaurantId, status: OrderStatus.OPEN },
    _sum: { totalRsd: true },
    _count: true,
  });
  const users = await tx.user.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });

  const payments = noPayments();
  const staff = new Map<string, StaffSalesDto>();
  const worker = (userId: string) => {
    const known = staff.get(userId);
    if (known) return known;
    const row: StaffSalesDto = {
      userId,
      name: users.find(({ id }) => id === userId)?.name ?? 'Nepoznat radnik',
      revenueRsd: 0,
      paidOrders: 0,
      payments: noPayments(),
      openedOrders: 0,
    };
    staff.set(userId, row);
    return row;
  };
  for (const { closedByUserId, paymentMethod, _sum, _count } of paid) {
    // CHECK u bazi garantuje oba podatka za naplaćen račun.
    if (!closedByUserId || !paymentMethod) continue;
    const amount = _sum.totalRsd ?? 0;
    const row = worker(closedByUserId);
    row.revenueRsd += amount;
    row.paidOrders += _count;
    row.payments[paymentMethod] += amount;
    payments[paymentMethod] += amount;
  }
  for (const { openedByUserId, _count } of opened) {
    worker(openedByUserId).openedOrders = _count;
  }

  const rows = [...staff.values()];
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const revenueRsd = sum(rows.map((row) => row.revenueRsd));
  const paidOrders = sum(rows.map((row) => row.paidOrders));
  return {
    from,
    to,
    dayStartsAt: dayStartsAt(hours),
    totals: {
      revenueRsd,
      paidOrders,
      averageRsd: paidOrders ? Math.round(revenueRsd / paidOrders) : 0,
      discountRsd: sum(items.map((item) => item.revenueRsd)) - revenueRsd,
    },
    payments,
    staff: rows.sort(
      (a, b) =>
        b.revenueRsd - a.revenueRsd || a.name.localeCompare(b.name, 'sr-Latn'),
    ),
    topItems: items.slice(0, TOP_ITEMS),
    reservations: countVisits(visits),
    openOrders: { count: unpaid._count, totalRsd: unpaid._sum.totalRsd ?? 0 },
  };
}

function noPayments(): PaymentTotalsDto {
  return {
    [PaymentMethod.CASH]: 0,
    [PaymentMethod.CARD]: 0,
    [PaymentMethod.OTHER]: 0,
  };
}

function countVisits(
  visits: { status: ReservationStatus; isWalkIn: boolean; _count: number }[],
): ReservationCountsDto {
  const counts: ReservationCountsDto = {
    confirmed: 0,
    seated: 0,
    walkIn: 0,
    noShow: 0,
    cancelled: 0,
  };
  for (const { status, isWalkIn, _count } of visits) {
    if (isWalkIn) {
      // Greškom upisan gost nije ni poseta ni otkazana rezervacija.
      if (status !== ReservationStatus.CANCELLED) counts.walkIn += _count;
      continue;
    }
    const key = COUNTED_AS[status];
    if (key) counts[key] += _count;
  }
  return counts;
}

const COUNTED_AS: Record<ReservationStatus, keyof ReservationCountsDto | null> =
  {
    HELD: null,
    CONFIRMED: 'confirmed',
    SEATED: 'seated',
    WALK_IN: 'walkIn',
    COMPLETED: 'seated',
    NO_SHOW: 'noShow',
    CANCELLED: 'cancelled',
  };
