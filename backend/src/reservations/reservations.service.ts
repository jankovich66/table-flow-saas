import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { RESTAURANT_TIME_ZONE, toLocal } from '../common/local-time';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Prisma, Reservation } from '../generated/prisma/client';
import {
  BookingMode,
  CheckInMethod,
  OrderStatus,
  ReservationStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import { arrivalDeadlineOf, newArrivalDeadline } from './arrival-window';
import {
  ConfirmReservationDto,
  HoldReservationDto,
  WalkInReservationDto,
} from './dto/create-reservation.dto';
import { ConfirmedReservationDto } from './dto/reservation.dto';
import { StaffReservationDto } from './dto/staff-reservation.dto';
import { TargetStatus } from './dto/update-reservation-status.dto';
import {
  checkOpeningHours,
  closingAfter,
  HoursProblem,
  OpeningHours,
} from './opening-hours';
import { leaveExternalTable } from './external-occupancy';
import { lockTables } from './lock-tables';
import { newReservationCode } from './reservation-code';
import { isOverlapError } from './overlap-error';
import { ReservationExpiryService } from './reservation-expiry.service';
import {
  addMinutes,
  BLOCKING_STATUSES,
  canTransition,
  CHECK_IN_EARLY_MINUTES,
  HOLD_MINUTES,
  MAX_DURATION_MINUTES,
  OPEN_ORDER_BLOCK_MINUTES,
  PAST_START_TOLERANCE_MINUTES,
  SEATED_STATUSES,
} from './reservation-rules';
import { TimeSlot } from './table-status';

interface NewReservation {
  restaurantId: string;
  tableId: string;
  guestCount: number;
  durationMinutes?: number;
  /** Bez vrednosti rezervacija počinje odmah. */
  startTime?: Date;
  status: 'HELD' | 'WALK_IN';
  guestName?: string;
  guestPhone?: string;
}

/** Kod lokala je zauzet retko, pa je i drugi pokušaj izuzetak. */
const CODE_ATTEMPTS = 10;

export const HOURS_FIELDS = {
  openingTime: true,
  closingTime: true,
  lastSeatingTime: true,
} as const;

export const HOURS_MESSAGE: Record<
  HoursProblem,
  (hours: OpeningHours) => string
> = {
  closed: ({ openingTime, closingTime }) =>
    `Lokal radi od ${openingTime} do ${closingTime}`,
  'last-seating': ({ lastSeatingTime }) =>
    `Poslednji prijem gostiju je u ${lastSeatingTime}`,
  'ends-late': ({ closingTime }) =>
    `Rezervacija mora da se završi do zatvaranja u ${closingTime}`,
};

@Injectable()
export class ReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expiry: ReservationExpiryService,
    private readonly notifier: TableStatusNotifier,
  ) {}

  async hold(dto: HoldReservationDto): Promise<Reservation> {
    const startTime = new Date(dto.startTime);
    if (startTime < addMinutes(new Date(), -PAST_START_TOLERANCE_MINUTES)) {
      throw new BadRequestException('Početak rezervacije je u prošlosti');
    }
    const reservation = await this.reserve({
      ...dto,
      startTime,
      status: ReservationStatus.HELD,
    });
    await this.notifier.notify(reservation, 'HOLD');
    return reservation;
  }

  async walkIn(
    dto: WalkInReservationDto,
    staffRestaurantId: string,
  ): Promise<Reservation> {
    assertOwnRestaurant(dto.restaurantId, staffRestaurantId);
    const reservation = await this.reserve({
      ...dto,
      status: ReservationStatus.WALK_IN,
    });
    await this.notifier.notify(reservation, 'WALK_IN');
    return reservation;
  }

  async confirm(
    id: string,
    dto: ConfirmReservationDto,
  ): Promise<ConfirmedReservationDto> {
    const { tableId } = await this.findOrThrow(id);
    const { capacity, restaurant } =
      await this.prisma.restaurantTable.findUniqueOrThrow({
        where: { id: tableId },
        select: {
          capacity: true,
          restaurant: {
            select: { bookingMode: true, noShowGraceMinutes: true },
          },
        },
      });
    if (restaurant.bookingMode === BookingMode.LIVE_ONLY) {
      throw liveOnlyException();
    }
    if (dto.guestCount !== undefined) {
      assertCapacity(dto.guestCount, capacity);
    }

    const manageToken = randomBytes(32).toString('base64url');
    const { confirmed, code } = await withFreeCode(async (code) => {
      // Uslov je u samom UPDATE-u, da potvrda i istek ne uspeju istovremeno.
      const [confirmed] = await this.prisma.reservation.updateManyAndReturn({
        where: {
          id,
          status: ReservationStatus.HELD,
          expiresAt: { gt: new Date() },
        },
        data: {
          guestName: dto.guestName,
          guestPhone: dto.guestPhone,
          guestCount: dto.guestCount,
          status: ReservationStatus.CONFIRMED,
          expiresAt: null,
          manageToken,
          code,
        },
      });
      return { confirmed, code };
    });
    if (confirmed) {
      await this.notifier.notify(confirmed, 'CONFIRM');
      return {
        ...confirmed,
        manageToken,
        code,
        arrivalDeadline: arrivalDeadlineOf(
          confirmed,
          restaurant.noShowGraceMinutes,
        ),
      };
    }

    await this.expiry.expire({ id });
    const current = await this.findOrThrow(id);
    // Samo istekle rezervacije zadržavaju expiresAt posle otkazivanja.
    if (current.status === ReservationStatus.CANCELLED && current.expiresAt) {
      throw new GoneException('Vreme za potvrdu rezervacije je isteklo');
    }
    throw new ConflictException(
      `Rezervacija u statusu ${current.status} ne može da se potvrdi`,
    );
  }

  /** Rezervacije koje zahvataju dati dan, i one započete pre ponoći. */
  async listForDay(
    restaurantId: string,
    date: string,
  ): Promise<StaffReservationDto[]> {
    await this.expiry.expire({ restaurantId });
    const [day] = await this.prisma.$queryRaw<TimeSlot[]>`
      SELECT
        ${date}::date::timestamp AT TIME ZONE ${RESTAURANT_TIME_ZONE}
          AS "startTime",
        (${date}::date + 1)::timestamp AT TIME ZONE ${RESTAURANT_TIME_ZONE}
          AS "endTime"`;
    const reservations = await this.prisma.reservation.findMany({
      where: {
        restaurantId,
        startTime: { lt: day.endTime },
        endTime: { gt: day.startTime },
      },
      include: { table: { select: { tableNumber: true } } },
      orderBy: [{ startTime: 'asc' }, { table: { tableNumber: 'asc' } }],
    });
    return reservations.map(({ table, ...reservation }) => ({
      ...reservation,
      tableNumber: table.tableNumber,
    }));
  }

  async findByCode(
    restaurantId: string,
    code: string,
  ): Promise<StaffReservationDto> {
    const found = await this.lookUpCode(restaurantId, code);
    if (!found) {
      throw new NotFoundException(
        'Nema rezervacije sa ovim kodom. Proveri cifre ili je potraži po imenu.',
      );
    }
    const { table, ...reservation } = found;
    return { ...reservation, tableNumber: table.tableNumber };
  }

  /** Gost koji je zakasnio nalazi se po kodu dok njegov termin još traje. */
  async lookUpCode(
    restaurantId: string,
    code: string,
  ): Promise<(Reservation & { table: { tableNumber: number } }) | null> {
    const include = { table: { select: { tableNumber: true } } } as const;
    const active = await this.prisma.reservation.findFirst({
      where: {
        restaurantId,
        code,
        status: { in: [ReservationStatus.CONFIRMED, ReservationStatus.SEATED] },
      },
      include,
    });
    return (
      active ??
      this.prisma.reservation.findFirst({
        where: {
          restaurantId,
          code,
          status: ReservationStatus.NO_SHOW,
          endTime: { gt: new Date() },
        },
        include,
        orderBy: { startTime: 'desc' },
      })
    );
  }

  /** Javno za goste, zato nikad ne dira potvrđene rezervacije. */
  async release(id: string): Promise<Reservation> {
    const [released] = await this.prisma.reservation.updateManyAndReturn({
      where: { id, status: ReservationStatus.HELD },
      data: { status: ReservationStatus.CANCELLED, expiresAt: null },
    });
    if (!released) {
      const { status } = await this.findOrThrow(id);
      throw new ConflictException(
        `Rezervacija u statusu ${status} nije zaključavanje`,
      );
    }
    await this.notifier.notify(released, 'CANCELLED');
    return released;
  }

  async updateStatus(
    id: string,
    status: TargetStatus,
    staffRestaurantId: string,
  ): Promise<Reservation> {
    const current = await this.findOrThrow(id);
    assertOwnRestaurant(current.restaurantId, staffRestaurantId);
    if (!canTransition(current.status, status)) {
      throw new ConflictException(
        'Stanje stola se u međuvremenu promenilo. Proveri ga i pokušaj ponovo.',
      );
    }

    if (status === ReservationStatus.SEATED) {
      return this.checkIn(current, CheckInMethod.STAFF);
    }
    if (
      status === ReservationStatus.NO_SHOW &&
      current.startTime > new Date()
    ) {
      throw new ConflictException('Termin rezervacije još nije počeo');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Isti red zaključava i otvaranje računa, pa se te dve radnje ne mešaju.
      await tx.$queryRaw`
        SELECT "id" FROM "RestaurantTable"
        WHERE "id" = ${current.tableId}::uuid FOR UPDATE`;
      const openOrder = await tx.tableOrder.findFirst({
        where: { reservationId: id, status: OrderStatus.OPEN },
      });
      if (openOrder) {
        throw new ConflictException(
          'Sto ima otvoren račun. Naplati ga ili poništi u POS kasi.',
        );
      }
      if (SEATED_STATUSES.includes(current.status)) {
        await leaveExternalTable(tx, current.tableId);
      }
      const [reservation] = await tx.reservation.updateManyAndReturn({
        where: { id, status: current.status, tableId: current.tableId },
        data: { status, expiresAt: null },
      });
      if (!reservation) {
        throw changedMeanwhile();
      }
      return reservation;
    });
    await this.notifier.notify(updated, status);
    return updated;
  }

  /**
   * Raniji dolazak pomera početak na sada, da sto odmah bude zauzet. Isto važi
   * za gosta koji je stigao posle roka, jer je sto dotle bio slobodan.
   */
  async checkIn(
    { id, tableId, status }: Reservation,
    method: CheckInMethod,
  ): Promise<Reservation> {
    const late = status === ReservationStatus.NO_SHOW;
    const { reservation, expired } = await this.changeTimes(
      tableId,
      async (tx) => {
        const current = await tx.reservation.findUniqueOrThrow({
          where: { id },
        });
        if (
          current.status !== status ||
          !canTransition(status, ReservationStatus.SEATED) ||
          current.tableId !== tableId
        ) {
          throw changedMeanwhile();
        }
        const now = new Date();
        if (addMinutes(now, CHECK_IN_EARLY_MINUTES) < current.startTime) {
          throw new ConflictException(
            `Dolazak može da se upiše najranije ${CHECK_IN_EARLY_MINUTES} minuta pre početka`,
          );
        }
        if (current.endTime <= now) {
          throw new ConflictException('Termin ove rezervacije je istekao');
        }
        if (await hasPreviousGuest(tx, current)) {
          throw new ConflictException(
            'Prethodni gost ima otvoren račun. Naplati ga ili prebaci na drugi sto.',
          );
        }
        if (
          late &&
          (await findConflict(tx, {
            id,
            tableId,
            startTime: now,
            endTime: current.endTime,
          }))
        ) {
          throw new ConflictException(
            'Sto je u međuvremenu dat drugom gostu. Izaberi drugi slobodan sto.',
          );
        }
        const early = now < current.startTime;
        if (
          early &&
          (await findConflict(tx, {
            id,
            tableId,
            startTime: now,
            endTime: current.startTime,
          }))
        ) {
          throw new ConflictException(
            'Prethodni gost je još za stolom. Prvo oslobodi sto.',
          );
        }
        return tx.reservation.update({
          where: { id },
          data: {
            status: ReservationStatus.SEATED,
            checkedInAt: now,
            checkInMethod: method,
            ...((early || late) && { startTime: now }),
            // Kod je možda već dobio neko drugi, a gostu više ne treba.
            ...(late && { code: null }),
          },
        });
      },
    );
    await this.expiry.notifyExpired(expired);
    await this.notifier.notify(reservation, 'SEATED');
    return reservation;
  }

  async extend(
    id: string,
    minutes: number,
    staffRestaurantId: string,
  ): Promise<Reservation> {
    const { restaurantId, tableId } = await this.findOrThrow(id);
    assertOwnRestaurant(restaurantId, staffRestaurantId);

    const { reservation, expired } = await this.changeTimes(
      tableId,
      async (tx) => {
        const current = await tx.reservation.findUniqueOrThrow({
          where: { id },
        });
        if (!SEATED_STATUSES.includes(current.status)) {
          throw new ConflictException('Gost više nije za ovim stolom');
        }
        if (current.tableId !== tableId) {
          throw changedMeanwhile();
        }
        // Gost koji je već probio vreme dobija produženje od ovog trenutka.
        const from = new Date(Math.max(current.endTime.getTime(), Date.now()));
        const endTime = addMinutes(from, minutes);
        if (endTime > addMinutes(current.startTime, MAX_DURATION_MINUTES)) {
          throw new ConflictException(
            `Boravak može da traje najviše ${MAX_DURATION_MINUTES / 60} sati`,
          );
        }
        const hours = await tx.restaurant.findUniqueOrThrow({
          where: { id: restaurantId },
          select: HOURS_FIELDS,
        });
        const closing = closingAfter(hours, current.startTime);
        if (closing && endTime > closing) {
          throw new ConflictException(
            `Ne može duže: lokal se zatvara u ${hours.closingTime}`,
          );
        }
        const conflict = await findConflict(tx, {
          id,
          tableId,
          startTime: current.endTime,
          endTime,
        });
        if (conflict) {
          throw overlapException(
            conflict,
            `Ne može duže: sledeća rezervacija počinje u ${toLocal(conflict.startTime).time}`,
          );
        }
        return tx.reservation.update({ where: { id }, data: { endTime } });
      },
    );
    await this.expiry.notifyExpired(expired);
    await this.notifier.notify(reservation, 'EXTENDED');
    return reservation;
  }

  /** Seli potvrđenu rezervaciju na drugi sto; termin i podaci gosta ostaju. */
  async reassignTable(
    id: string,
    tableId: string,
    staffRestaurantId: string,
  ): Promise<Reservation> {
    const from = await this.findOrThrow(id);
    assertOwnRestaurant(from.restaurantId, staffRestaurantId);
    if (from.tableId === tableId) {
      throw new ConflictException('Rezervacija je već na ovom stolu');
    }
    const { reservation, expired } = await this.prisma
      .$transaction(async (tx) => {
        const tables = await lockTables(tx, staffRestaurantId, [
          from.tableId,
          tableId,
        ]);
        const current = await tx.reservation.findUniqueOrThrow({
          where: { id },
        });
        if (current.tableId !== from.tableId) {
          throw changedMeanwhile();
        }
        if (current.status !== ReservationStatus.CONFIRMED) {
          throw new ConflictException(
            'Na drugi sto može samo potvrđena rezervacija čiji gost još nije stigao',
          );
        }
        const now = new Date();
        if (current.endTime <= now) {
          throw new ConflictException('Termin ove rezervacije je istekao');
        }
        const target = tables.find((table) => table.id === tableId)!;
        if (current.guestCount > target.capacity) {
          throw new ConflictException(
            `Sto prima najviše ${target.capacity} gostiju, a rezervacija je za ${current.guestCount}`,
          );
        }
        const expired = await this.expiry.cancelExpired(tx, { tableId });
        const conflict = await findConflict(tx, { ...current, tableId });
        if (conflict) {
          throw overlapException(conflict);
        }
        // Gost na novom stolu je ostao duže i još nije platio.
        if (
          current.startTime < addMinutes(now, OPEN_ORDER_BLOCK_MINUTES) &&
          (await isTableOpen(tx, tableId))
        ) {
          throw overlapException();
        }
        const { noShowGraceMinutes } = await tx.restaurant.findUniqueOrThrow({
          where: { id: staffRestaurantId },
          select: { noShowGraceMinutes: true },
        });
        const reservation = await tx.reservation.update({
          where: { id },
          data: {
            tableId,
            // Gost tek treba da sazna za nov sto, pa rok teče ispočetka.
            ...(current.startTime <= now && {
              arrivalDeadline: newArrivalDeadline(now, noShowGraceMinutes),
            }),
          },
        });
        return { reservation, expired };
      })
      .catch((error: unknown) => {
        throw isOverlapError(error) ? overlapException() : error;
      });
    await this.expiry.notifyExpired(expired);
    await this.notifier.notify(from, 'TRANSFERRED');
    await this.notifier.notify(reservation, 'TRANSFERRED');
    return reservation;
  }

  /** Menja vreme rezervacije uz isto zaključavanje stola kao nova rezervacija. */
  private async changeTimes(
    tableId: string,
    change: (tx: Prisma.TransactionClient) => Promise<Reservation>,
  ): Promise<{ reservation: Reservation; expired: Reservation[] }> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT "id" FROM "RestaurantTable"
          WHERE "id" = ${tableId}::uuid FOR UPDATE`;
        const expired = await this.expiry.cancelExpired(tx, { tableId });
        return { reservation: await change(tx), expired };
      });
    } catch (error) {
      throw isOverlapError(error) ? overlapException() : error;
    }
  }

  private async reserve(input: NewReservation): Promise<Reservation> {
    const { restaurantId, tableId, guestCount, status } = input;
    try {
      const { reservation, expired } = await this.prisma.$transaction(
        async (tx) => {
          // Zaključan red stola: zahtevi za isti sto idu jedan po jedan.
          const [table] = await lockTables(tx, restaurantId, [tableId]);
          assertCapacity(guestCount, table.capacity);

          // Promena podešavanja lokala čeka da se ovaj upis završi.
          await tx.$queryRaw`
            SELECT "id" FROM "Restaurant"
            WHERE "id" = ${restaurantId}::uuid FOR SHARE`;
          const { defaultReservationDurationMinutes, bookingMode, ...hours } =
            await tx.restaurant.findUniqueOrThrow({
              where: { id: restaurantId },
              select: {
                ...HOURS_FIELDS,
                defaultReservationDurationMinutes: true,
                bookingMode: true,
              },
            });
          if (
            status === ReservationStatus.HELD &&
            bookingMode === BookingMode.LIVE_ONLY
          ) {
            throw liveOnlyException();
          }
          const now = new Date();
          const startTime = input.startTime ?? now;
          const endTime = addMinutes(
            startTime,
            input.durationMinutes ?? defaultReservationDurationMinutes,
          );
          const problem = checkOpeningHours(hours, startTime, endTime);
          if (problem) {
            throw new BadRequestException(HOURS_MESSAGE[problem](hours));
          }

          const expired = await this.expiry.cancelExpired(tx, { tableId });
          const conflict = await findConflict(tx, {
            tableId,
            startTime,
            endTime,
          });
          if (conflict) {
            throw overlapException(conflict);
          }
          // Gost je ostao duže od predviđenog i još nije platio.
          if (
            startTime < addMinutes(now, OPEN_ORDER_BLOCK_MINUTES) &&
            (await isTableOpen(tx, tableId))
          ) {
            throw overlapException();
          }

          const reservation = await tx.reservation.create({
            data: {
              restaurantId,
              tableId,
              guestCount,
              status,
              isWalkIn: status === ReservationStatus.WALK_IN,
              startTime,
              endTime,
              guestName: input.guestName,
              guestPhone: input.guestPhone,
              expiresAt:
                status === ReservationStatus.HELD
                  ? addMinutes(now, HOLD_MINUTES)
                  : null,
            },
          });
          return { reservation, expired };
        },
      );
      await this.expiry.notifyExpired(expired);
      return reservation;
    } catch (error) {
      if (isOverlapError(error)) {
        throw overlapException();
      }
      throw error;
    }
  }

  private async findOrThrow(id: string): Promise<Reservation> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id },
    });
    if (!reservation) {
      throw new NotFoundException('Rezervacija ne postoji');
    }
    return reservation;
  }
}

/** Ponavlja upis sa novim kodom ako je izvučeni već u upotrebi u lokalu. */
async function withFreeCode<T>(
  write: (code: string) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await write(newReservationCode());
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === CODE_ATTEMPTS) {
        throw error;
      }
    }
  }
}

function assertOwnRestaurant(
  restaurantId: string,
  staffRestaurantId: string,
): void {
  if (restaurantId !== staffRestaurantId) {
    throw new ForbiddenException('Nemaš pristup ovom lokalu');
  }
}

function assertCapacity(guestCount: number, capacity: number): void {
  if (guestCount > capacity) {
    throw new BadRequestException(`Sto prima najviše ${capacity} gostiju`);
  }
}

/** Prva rezervacija koja zauzima sto u datom vremenu, osim one sa datim ID-em. */
function findConflict(
  tx: Prisma.TransactionClient,
  slot: TimeSlot & { tableId: string; id?: string },
): Promise<Reservation | null> {
  return tx.reservation.findFirst({
    where: {
      ...(slot.id && { id: { not: slot.id } }),
      tableId: slot.tableId,
      status: { in: BLOCKING_STATUSES },
      startTime: { lt: slot.endTime },
      endTime: { gt: slot.startTime },
    },
    orderBy: { startTime: 'asc' },
  });
}

export function findOpenOrder(
  tx: Prisma.TransactionClient,
  tableId: string,
): Promise<{ id: string } | null> {
  return tx.tableOrder.findFirst({
    where: { tableId, status: OrderStatus.OPEN },
    select: { id: true },
  });
}

/** Sto je otvoren u našoj ili u spoljnoj kasi. */
export async function isTableOpen(
  tx: Prisma.TransactionClient,
  tableId: string,
): Promise<boolean> {
  return (
    (await findOpenOrder(tx, tableId)) !== null ||
    (await tx.externalTableOccupancy.count({ where: { tableId } })) > 0
  );
}

/**
 * Za stolom je i dalje neko ko nije ovaj gost. U spoljnoj kasi konobar često
 * prvo otvori račun, pa tek onda unese kod: sto otvoren oko početka termina
 * pripada gostu sa rezervacijom. Za zakasnelog gosta to više ne može da se zna.
 */
async function hasPreviousGuest(
  tx: Prisma.TransactionClient,
  { tableId, startTime, status }: Reservation,
): Promise<boolean> {
  if (await findOpenOrder(tx, tableId)) {
    return true;
  }
  const external = await tx.externalTableOccupancy.findUnique({
    where: { tableId },
  });
  return (
    !!external &&
    (status === ReservationStatus.NO_SHOW ||
      external.openedAt < addMinutes(startTime, -CHECK_IN_EARLY_MINUTES))
  );
}

function liveOnlyException(): ConflictException {
  return new ConflictException(
    'Ovaj lokal ne prima rezervacije. Dođi i zauzmi slobodan sto.',
  );
}

export function changedMeanwhile(): ConflictException {
  return new ConflictException(
    'Rezervacija je u međuvremenu promenjena, pokušaj ponovo',
  );
}

function overlapException(
  conflict?: TimeSlot,
  message = 'Sto je zauzet u traženom terminu',
): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message,
    ...(conflict && {
      conflict: {
        startTime: conflict.startTime.toISOString(),
        endTime: conflict.endTime.toISOString(),
      },
    }),
  });
}
