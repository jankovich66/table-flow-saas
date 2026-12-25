import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Reservation } from '../generated/prisma/client';
import { ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import {
  ConfirmReservationDto,
  HoldReservationDto,
  WalkInReservationDto,
} from './dto/create-reservation.dto';
import { StaffReservationDto } from './dto/staff-reservation.dto';
import { TargetStatus } from './dto/update-reservation-status.dto';
import { isOverlapError } from './overlap-error';
import { ReservationExpiryService } from './reservation-expiry.service';
import {
  addMinutes,
  BLOCKING_STATUSES,
  canTransition,
  DEFAULT_DURATION_MINUTES,
  HOLD_MINUTES,
  PAST_START_TOLERANCE_MINUTES,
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

/** Svi restorani su za sada u istoj vremenskoj zoni. */
const RESTAURANT_TIME_ZONE = 'Europe/Belgrade';

interface LockedTable {
  capacity: number;
}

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

  async confirm(id: string, dto: ConfirmReservationDto): Promise<Reservation> {
    if (dto.guestCount !== undefined) {
      const { tableId } = await this.findOrThrow(id);
      const { capacity } = await this.prisma.restaurantTable.findUniqueOrThrow({
        where: { id: tableId },
        select: { capacity: true },
      });
      assertCapacity(dto.guestCount, capacity);
    }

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
      },
    });
    if (confirmed) {
      await this.notifier.notify(confirmed, 'CONFIRM');
      return confirmed;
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
        `Promena statusa iz ${current.status} u ${status} nije dozvoljena`,
      );
    }

    const [updated] = await this.prisma.reservation.updateManyAndReturn({
      where: { id, status: current.status },
      data: { status, expiresAt: null },
    });
    if (!updated) {
      throw new ConflictException(
        'Rezervacija je u međuvremenu promenjena, pokušaj ponovo',
      );
    }
    await this.notifier.notify(updated, status);
    return updated;
  }

  private async reserve(input: NewReservation): Promise<Reservation> {
    const { restaurantId, tableId, guestCount, status } = input;
    try {
      const { reservation, expired } = await this.prisma.$transaction(
        async (tx) => {
          // Zaključan red stola: zahtevi za isti sto idu jedan po jedan.
          const [table] = await tx.$queryRaw<LockedTable[]>`
            SELECT "capacity" FROM "RestaurantTable"
            WHERE "id" = ${tableId}::uuid
              AND "restaurantId" = ${restaurantId}::uuid
              AND "archivedAt" IS NULL
            FOR UPDATE`;
          if (!table) {
            throw new NotFoundException('Sto ne postoji u ovom restoranu');
          }
          assertCapacity(guestCount, table.capacity);

          const expired = await this.expiry.cancelExpired(tx, { tableId });

          const now = new Date();
          const startTime = input.startTime ?? now;
          const endTime = addMinutes(
            startTime,
            input.durationMinutes ?? DEFAULT_DURATION_MINUTES,
          );
          const conflict = await tx.reservation.findFirst({
            where: {
              tableId,
              status: { in: BLOCKING_STATUSES },
              startTime: { lt: endTime },
              endTime: { gt: startTime },
            },
            orderBy: { startTime: 'asc' },
          });
          if (conflict) {
            throw overlapException(conflict);
          }

          const reservation = await tx.reservation.create({
            data: {
              restaurantId,
              tableId,
              guestCount,
              status,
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

function assertOwnRestaurant(
  restaurantId: string,
  staffRestaurantId: string,
): void {
  if (restaurantId !== staffRestaurantId) {
    throw new ForbiddenException('Nemaš pristup ovom restoranu');
  }
}

function assertCapacity(guestCount: number, capacity: number): void {
  if (guestCount > capacity) {
    throw new BadRequestException(`Sto prima najviše ${capacity} gostiju`);
  }
}

function overlapException(conflict?: TimeSlot): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: 'Sto je zauzet u traženom terminu',
    ...(conflict && {
      conflict: {
        startTime: conflict.startTime.toISOString(),
        endTime: conflict.endTime.toISOString(),
      },
    }),
  });
}
