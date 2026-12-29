import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { toLocal } from '../common/local-time';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Prisma, Reservation } from '../generated/prisma/client';
import { PosMode, ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusChangeReason } from '../realtime/table-status-changed.event';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import { restartArrivalWindow } from '../reservations/arrival-window';
import { LockedTable, lockTables } from '../reservations/lock-tables';
import { checkOpeningHours, closingAfter } from '../reservations/opening-hours';
import { isOverlapError } from '../reservations/overlap-error';
import { ReservationExpiryService } from '../reservations/reservation-expiry.service';
import {
  addMinutes,
  BLOCKING_STATUSES,
  GUARD_MINUTES,
  MIN_BEFORE_RESERVATION_MINUTES,
  MIN_DURATION_MINUTES,
  OPEN_ORDER_BLOCK_MINUTES,
  SEATED_STATUSES,
} from '../reservations/reservation-rules';
import {
  findOpenOrder,
  HOURS_FIELDS,
  HOURS_MESSAGE,
} from '../reservations/reservations.service';
import { externalPosException } from './built-in-pos.guard';
import { OpenOrderDto, OrderDto, TransferOrderDto } from './dto/pos.dto';
import { lockOpenOrder, ORDER_FIELDS, toOrderDto } from './orders';

/** Otvaranje i prebacivanje računa, zajedno sa zauzećem stola. */
@Injectable()
export class PosTablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expiry: ReservationExpiryService,
    private readonly notifier: TableStatusNotifier,
  ) {}

  async open(
    restaurantId: string,
    userId: string,
    tableId: string,
    { guestCount = 1, note = null, acknowledgedReservationId }: OpenOrderDto,
  ): Promise<OrderDto> {
    const { order, seated, expired } = await this.prisma
      .$transaction(async (tx) => {
        const [table] = await lockTables(tx, restaurantId, [tableId]);
        await assertBuiltInPos(tx, restaurantId);
        if (await findOpenOrder(tx, tableId)) {
          throw alreadyOpen();
        }
        const expired = await this.expiry.cancelExpired(tx, { tableId });
        const now = new Date();
        const [current] = await blockingFrom(tx, tableId, now);
        const guest =
          current && SEATED_STATUSES.includes(current.status) ? current : null;
        const seated = guest
          ? null
          : await this.seat(tx, {
              restaurantId,
              table,
              guestCount,
              now,
              next: current,
              acknowledgedReservationId,
            });
        const order = await tx.tableOrder.create({
          data: {
            restaurantId,
            tableId,
            reservationId: (guest ?? seated)?.id,
            openedByUserId: userId,
            seatedByPos: !guest,
            note,
          },
          select: ORDER_FIELDS,
        });
        return { order, seated, expired };
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error)
          ? alreadyOpen()
          : isOverlapError(error)
            ? new ConflictException('Sto je upravo zauzet')
            : error;
      });
    await this.expiry.notifyExpired(expired);
    if (seated) {
      await this.notifier.notify(seated, 'WALK_IN');
    }
    return toOrderDto(order);
  }

  async transfer(
    restaurantId: string,
    orderId: string,
    { tableId, acknowledgedReservationId }: TransferOrderDto,
  ): Promise<OrderDto> {
    const { order, from, to, expired } = await this.prisma
      .$transaction(async (tx) => {
        await lockOpenOrder(tx, restaurantId, orderId);
        const current = await tx.tableOrder.findUniqueOrThrow({
          where: { id: orderId },
          select: { tableId: true, reservation: true },
        });
        if (current.tableId === tableId) {
          throw new ConflictException('Račun je već na ovom stolu');
        }
        const tables = await lockTables(tx, restaurantId, [
          current.tableId,
          tableId,
        ]);
        if (await findOpenOrder(tx, tableId)) {
          throw alreadyOpen();
        }
        const expired = await this.expiry.cancelExpired(tx, { tableId });
        const from = current.reservation;
        const to =
          from &&
          (await moveGuest(
            tx,
            from,
            tables.find(({ id }) => id === tableId)!,
            acknowledgedReservationId,
          ));
        const order = await tx.tableOrder.update({
          where: { id: orderId },
          data: { tableId },
          select: ORDER_FIELDS,
        });
        await restartArrivalWindow(tx, current.tableId);
        return { order, from, to, expired };
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error) || isOverlapError(error)
          ? new ConflictException('Sto je upravo zauzet')
          : error;
      });
    await this.expiry.notifyExpired(expired);
    if (from && to) {
      await this.notifyUntilNow(from, 'TRANSFERRED');
      await this.notifyUntilNow(to, 'TRANSFERRED');
    }
    return toOrderDto(order);
  }

  /**
   * Gost je mogao da ostane duže od predviđenog. Događaj zato obuhvata i ovaj
   * trenutak, da ga prime i stranice koje gledaju samo sadašnje stanje.
   */
  notifyUntilNow(
    reservation: Reservation,
    reason: TableStatusChangeReason,
  ): Promise<void> {
    const soon = addMinutes(new Date(), 1);
    const endTime = reservation.endTime > soon ? reservation.endTime : soon;
    return this.notifier.notify({ ...reservation, endTime }, reason);
  }

  /** Zauzima slobodan sto; boravak se skraćuje do naredne obaveze. */
  private async seat(
    tx: Prisma.TransactionClient,
    {
      restaurantId,
      table,
      guestCount,
      now,
      next,
      acknowledgedReservationId,
    }: {
      restaurantId: string;
      table: LockedTable;
      guestCount: number;
      now: Date;
      next?: Reservation;
      acknowledgedReservationId?: string;
    },
  ): Promise<Reservation> {
    if (next && next.startTime <= now) {
      throw new ConflictException(
        next.status === ReservationStatus.HELD
          ? 'Gost upravo rezerviše ovaj sto. Sačekaj da potvrdi ili odustane.'
          : 'Sto je rezervisan. Prvo upiši dolazak gosta.',
      );
    }
    assertAcknowledged(next, now, acknowledgedReservationId);
    if (guestCount > table.capacity) {
      throw new BadRequestException(
        `Sto prima najviše ${table.capacity} gostiju`,
      );
    }
    // Promena podešavanja lokala čeka da se ovaj upis završi.
    await tx.$queryRaw`
      SELECT "id" FROM "Restaurant"
      WHERE "id" = ${restaurantId}::uuid FOR SHARE`;
    const { defaultReservationDurationMinutes, ...hours } =
      await tx.restaurant.findUniqueOrThrow({
        where: { id: restaurantId },
        select: { ...HOURS_FIELDS, defaultReservationDurationMinutes: true },
      });
    const problem = checkOpeningHours(hours, now, now);
    if (problem) {
      throw new ConflictException(HOURS_MESSAGE[problem](hours));
    }
    const closing = closingAfter(hours, now);
    const endTime = earliest(
      addMinutes(now, defaultReservationDurationMinutes),
      closing,
      next?.startTime,
    );
    if (endTime < addMinutes(now, MIN_DURATION_MINUTES)) {
      throw new ConflictException(
        next && endTime.getTime() === next.startTime.getTime()
          ? `Rezervacija za ovaj sto počinje u ${toLocal(next.startTime).time}`
          : `Lokal se zatvara u ${hours.closingTime}`,
      );
    }
    return tx.reservation.create({
      data: {
        restaurantId,
        tableId: table.id,
        guestCount,
        status: ReservationStatus.WALK_IN,
        isWalkIn: true,
        startTime: now,
        endTime,
      },
    });
  }
}

/** Čeka započetu promenu režima, a nova čeka da se ovaj račun upiše. */
async function assertBuiltInPos(
  tx: Prisma.TransactionClient,
  restaurantId: string,
): Promise<void> {
  const [{ posMode }] = await tx.$queryRaw<{ posMode: PosMode }[]>`
    SELECT "posMode" FROM "Restaurant"
    WHERE "id" = ${restaurantId}::uuid FOR SHARE`;
  if (posMode !== PosMode.BUILT_IN) {
    throw externalPosException();
  }
}

async function moveGuest(
  tx: Prisma.TransactionClient,
  guest: Reservation,
  target: LockedTable,
  acknowledgedReservationId?: string,
): Promise<Reservation> {
  if (guest.guestCount > target.capacity) {
    throw new ConflictException(
      `Sto prima najviše ${target.capacity} gostiju, a za ovim ih je ${guest.guestCount}`,
    );
  }
  const now = new Date();
  // Gost koji je probio vreme dobija bar još malo na novom stolu.
  const soon = addMinutes(now, OPEN_ORDER_BLOCK_MINUTES);
  const [next] = await blockingFrom(tx, target.id, now);
  if (next && next.startTime < soon) {
    throw new ConflictException(
      next.startTime <= now
        ? 'Izabrani sto nije slobodan'
        : `Rezervacija za izabrani sto počinje u ${toLocal(next.startTime).time}`,
    );
  }
  assertAcknowledged(next, now, acknowledgedReservationId);
  // Ranije zauzeće novog stola ne sme da se preklopi sa ovim.
  const previous = await tx.reservation.findFirst({
    where: {
      tableId: target.id,
      status: { in: BLOCKING_STATUSES },
      endTime: { gt: guest.startTime, lte: now },
    },
    orderBy: { endTime: 'desc' },
  });
  return tx.reservation.update({
    where: { id: guest.id },
    data: {
      tableId: target.id,
      startTime: previous?.endTime ?? guest.startTime,
      endTime: earliest(
        guest.endTime > soon ? guest.endTime : soon,
        next?.startTime,
      ),
    },
  });
}

/** Zauzeća stola koja traju ili tek dolaze, po vremenu. */
function blockingFrom(
  tx: Prisma.TransactionClient,
  tableId: string,
  now: Date,
): Promise<Reservation[]> {
  return tx.reservation.findMany({
    where: {
      tableId,
      status: { in: BLOCKING_STATUSES },
      endTime: { gt: now },
    },
    orderBy: { startTime: 'asc' },
    take: 1,
  });
}

/**
 * Konobar mora da zna da gost može da ostane samo do naredne rezervacije.
 * Proverava i server, jer kasa može da prikazuje starije stanje.
 */
function assertAcknowledged(
  next: Reservation | undefined,
  now: Date,
  acknowledgedId?: string,
): void {
  if (
    next?.status !== ReservationStatus.CONFIRMED ||
    next.startTime > addMinutes(now, GUARD_MINUTES)
  ) {
    return;
  }
  const { time } = toLocal(next.startTime);
  if (next.startTime < addMinutes(now, MIN_BEFORE_RESERVATION_MINUTES)) {
    throw new ConflictException(
      `Rezervacija za ovaj sto počinje u ${time}. Izaberi drugi slobodan sto.`,
    );
  }
  if (next.id !== acknowledgedId) {
    throw new ConflictException(
      `Ovaj sto ima rezervaciju u ${time}. Izaberi ga ponovo i potvrdi.`,
    );
  }
}

function earliest(first: Date, ...others: (Date | null | undefined)[]): Date {
  return others.reduce<Date>(
    (min, date) => (date && date < min ? date : min),
    first,
  );
}

function alreadyOpen(): ConflictException {
  return new ConflictException(`Sto već ima otvoren račun`);
}
