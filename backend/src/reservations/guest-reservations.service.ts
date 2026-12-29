import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import { ManagedReservationDto } from './dto/managed-reservation.dto';
import { arrivalDeadlineOf } from './arrival-window';
import { addMinutes, GUEST_CANCEL_MINUTES } from './reservation-rules';
import { changedMeanwhile } from './reservations.service';

const TOKEN_FORMAT = /^[\w-]{43}$/;

/** Gost bez naloga: ko ima link, vidi i otkazuje samo tu rezervaciju. */
@Injectable()
export class GuestReservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: TableStatusNotifier,
  ) {}

  async get(manageToken: string): Promise<ManagedReservationDto> {
    const reservation = TOKEN_FORMAT.test(manageToken)
      ? await this.prisma.reservation.findUnique({
          where: { manageToken },
          select: {
            startTime: true,
            endTime: true,
            guestCount: true,
            guestName: true,
            status: true,
            code: true,
            arrivalDeadline: true,
            restaurant: {
              select: {
                name: true,
                slug: true,
                address: true,
                city: true,
                noShowGraceMinutes: true,
              },
            },
            table: {
              select: {
                tableNumber: true,
                zone: { select: { name: true } },
                orders: {
                  where: { status: OrderStatus.OPEN },
                  select: { id: true },
                },
                externalOccupancy: { select: { tableId: true } },
              },
            },
          },
        })
      : null;
    if (!reservation) {
      throw notFound();
    }
    const { restaurant, table, ...details } = reservation;
    const cancelUntil = addMinutes(details.startTime, -GUEST_CANCEL_MINUTES);
    const { status, code } = details;
    const waitingForTable =
      status === ReservationStatus.CONFIRMED &&
      details.startTime <= new Date() &&
      (table.orders.length > 0 || table.externalOccupancy !== null);
    return {
      ...details,
      code:
        status === ReservationStatus.CONFIRMED ||
        status === ReservationStatus.SEATED
          ? code
          : null,
      // Dok su prethodni gosti za stolom, rok ne teče.
      arrivalDeadline:
        code === null || waitingForTable
          ? null
          : arrivalDeadlineOf(details, restaurant.noShowGraceMinutes),
      waitingForTable,
      restaurantName: restaurant.name,
      restaurantSlug: restaurant.slug,
      address: restaurant.address,
      city: restaurant.city,
      zoneName: table.zone.name,
      tableNumber: table.tableNumber,
      canCancel:
        status === ReservationStatus.CONFIRMED && cancelUntil >= new Date(),
      cancelUntil,
    };
  }

  async cancel(manageToken: string): Promise<ManagedReservationDto> {
    const { status, canCancel } = await this.get(manageToken);
    if (!canCancel) {
      throw new ConflictException(
        status === ReservationStatus.CONFIRMED
          ? `Rezervacija može da se otkaže najkasnije ${GUEST_CANCEL_MINUTES} minuta pre početka. Javi se lokalu.`
          : status === ReservationStatus.CANCELLED
            ? 'Rezervacija je već otkazana'
            : 'Ova rezervacija više ne može da se otkaže',
      );
    }
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const { id, tableId } = await tx.reservation.findUniqueOrThrow({
        where: { manageToken },
      });
      // Isti red zaključavaju upis dolaska i premeštanje na drugi sto.
      await tx.$queryRaw`
        SELECT "id" FROM "RestaurantTable"
        WHERE "id" = ${tableId}::uuid FOR UPDATE`;
      const [reservation] = await tx.reservation.updateManyAndReturn({
        where: {
          id,
          tableId,
          status: ReservationStatus.CONFIRMED,
          startTime: { gte: addMinutes(new Date(), GUEST_CANCEL_MINUTES) },
        },
        data: { status: ReservationStatus.CANCELLED },
      });
      if (!reservation) {
        throw changedMeanwhile();
      }
      return reservation;
    });
    await this.notifier.notify(cancelled, 'CANCELLED');
    return this.get(manageToken);
  }
}

function notFound(): NotFoundException {
  return new NotFoundException(
    'Rezervacija nije pronađena. Proveri da li je link ceo.',
  );
}
