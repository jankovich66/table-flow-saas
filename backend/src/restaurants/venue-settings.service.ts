import { Injectable } from '@nestjs/common';
import { BookingMode, ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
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
} as const;

type SavedSettings = Omit<
  VenueSettingsDto,
  'upcomingReservations' | 'upcomingOutsideHours'
>;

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
    const { venue, released } = await this.prisma.$transaction(async (tx) => {
      // UPDATE čeka započeta zaključavanja stolova, a nova čekaju njega.
      const venue = await tx.restaurant.update({
        where: { id: restaurantId },
        data: dto,
        select: SETTINGS_FIELDS,
      });
      assertUsableHours(venue, venue.defaultReservationDurationMinutes);
      const released =
        venue.bookingMode === BookingMode.LIVE_ONLY
          ? await tx.reservation.updateManyAndReturn({
              where: { restaurantId, status: ReservationStatus.HELD },
              data: { status: ReservationStatus.CANCELLED, expiresAt: null },
            })
          : [];
      return { venue, released };
    });

    await Promise.all(
      released.map((reservation) =>
        this.notifier.notify(reservation, 'CANCELLED'),
      ),
    );
    this.gateway.emitRestaurantUpdated({ restaurantId });
    return this.withUpcoming(venue);
  }

  private async withUpcoming(venue: SavedSettings): Promise<VenueSettingsDto> {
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
      upcomingReservations: upcoming.length,
      upcomingOutsideHours: upcoming.filter(
        ({ startTime, endTime }) =>
          checkOpeningHours(venue, startTime, endTime) !== null,
      ).length,
    };
  }
}
