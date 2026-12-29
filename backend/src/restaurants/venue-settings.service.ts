import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import {
  BookingMode,
  OrderStatus,
  PosMode,
  ReservationStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import {
  lockExternalPos,
  releaseExternalTables,
} from '../reservations/external-occupancy';
import { checkOpeningHours } from '../reservations/opening-hours';
import {
  UpdateVenueSettingsDto,
  VenueSettingsDto,
} from './dto/venue-settings.dto';
import { RESTAURANT_FIELDS } from './restaurants.service';
import { assertUsableHours } from './usable-hours';

/** Uz javne podatke lokala, i ono što vidi samo administrator. */
const SETTINGS_FIELDS = {
  ...RESTAURANT_FIELDS,
  noShowGraceMinutes: true,
  qrCheckInEnabled: true,
  posMode: true,
  externalPosKeyHash: true,
  externalPosLastSyncAt: true,
} as const;

type SavedSettings = Prisma.RestaurantGetPayload<{
  select: typeof SETTINGS_FIELDS;
}>;

@Injectable()
export class VenueSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
    private readonly notifier: TableStatusNotifier,
  ) {}

  async get(restaurantId: string): Promise<VenueSettingsDto> {
    const venue = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: SETTINGS_FIELDS,
    });
    return this.withUpcoming(venue);
  }

  /** Slug se ne menja sa nazivom, da postojeći linkovi nastave da rade. */
  async update(
    restaurantId: string,
    dto: UpdateVenueSettingsDto,
  ): Promise<VenueSettingsDto> {
    const { venue, released, freed } = await this.prisma.$transaction(
      async (tx) => {
        await lockExternalPos(tx, restaurantId);
        const freed =
          dto.posMode === PosMode.BUILT_IN
            ? await releaseExternalTables(tx, restaurantId)
            : [];
        // UPDATE čeka započeta zaključavanja stolova, a nova čekaju njega.
        const venue = await tx.restaurant.update({
          where: { id: restaurantId },
          data: dto,
          select: SETTINGS_FIELDS,
        });
        if (dto.posMode === PosMode.EXTERNAL) {
          await assertNoOpenOrders(tx, restaurantId);
        }
        assertUsableHours(venue, venue.defaultReservationDurationMinutes);
        const released =
          venue.bookingMode === BookingMode.LIVE_ONLY
            ? await tx.reservation.updateManyAndReturn({
                where: { restaurantId, status: ReservationStatus.HELD },
                data: { status: ReservationStatus.CANCELLED, expiresAt: null },
              })
            : [];
        return { venue, released, freed };
      },
    );

    await Promise.all(
      released.map((reservation) =>
        this.notifier.notify(reservation, 'CANCELLED'),
      ),
    );
    await this.notifier.notifyNow(restaurantId, freed, 'POS_CLOSED');
    this.gateway.emitRestaurantUpdated({ restaurantId });
    return this.withUpcoming(venue);
  }

  private async withUpcoming({
    externalPosKeyHash,
    ...venue
  }: SavedSettings): Promise<VenueSettingsDto> {
    const upcoming = await this.prisma.reservation.findMany({
      where: {
        restaurantId: venue.id,
        status: ReservationStatus.CONFIRMED,
        startTime: { gt: new Date() },
      },
      select: { startTime: true, endTime: true },
    });
    return {
      ...venue,
      externalPosKeyActive: externalPosKeyHash !== null,
      upcomingReservations: upcoming.length,
      upcomingOutsideHours: upcoming.filter(
        ({ startTime, endTime }) =>
          checkOpeningHours(venue, startTime, endTime) !== null,
      ).length,
    };
  }
}

/** Račun otvoren u našoj kasi posle prelaska više ne bi mogao da se naplati. */
async function assertNoOpenOrders(
  tx: Prisma.TransactionClient,
  restaurantId: string,
): Promise<void> {
  const open = await tx.tableOrder.count({
    where: { restaurantId, status: OrderStatus.OPEN },
  });
  if (open > 0) {
    throw new ConflictException(
      `U POS kasi ima otvorenih računa (${open}). Naplati ih ili poništi pre prelaska na svoju kasu.`,
    );
  }
}
