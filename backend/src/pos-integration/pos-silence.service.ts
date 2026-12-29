import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PosMode } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import {
  lockExternalPos,
  POS_SILENCE_MINUTES,
  releaseExternalTables,
} from '../reservations/external-occupancy';
import { addMinutes } from '../reservations/reservation-rules';

const CHECK_INTERVAL_MS = 30_000;

/** Prati kase koje su prestale da se javljaju. */
@Injectable()
export class PosSilenceService {
  private readonly logger = new Logger(PosSilenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
    private readonly notifier: TableStatusNotifier,
  ) {}

  @Interval(CHECK_INTERVAL_MS)
  async check(): Promise<void> {
    try {
      await this.announceSilent();
      await this.releaseForgotten();
    } catch (error) {
      this.logger.error(
        'Provera spoljnih kasa nije uspela',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Otvorene stranice učitavaju oznaku čim kasa predugo ćuti. */
  async announceSilent(now = new Date()): Promise<void> {
    const limit = addMinutes(now, -POS_SILENCE_MINUTES);
    // Malo šire od razmaka provera: ponovljen događaj ne smeta, propušten da.
    const from = new Date(limit.getTime() - 1.5 * CHECK_INTERVAL_MS);
    const silent = await this.prisma.restaurant.findMany({
      where: {
        posMode: PosMode.EXTERNAL,
        externalPosLastSyncAt: { gte: from, lt: limit },
      },
      select: { id: true },
    });
    for (const { id } of silent) {
      this.gateway.emitRestaurantUpdated({ restaurantId: id });
    }
  }

  /**
   * Ugašen računar ne sme da drži salu zauzetom do sutra: posle još jednog
   * uobičajenog boravka stolovi se oslobađaju.
   */
  async releaseForgotten(now = new Date()): Promise<void> {
    const venues = await this.prisma.restaurant.findMany({
      where: { externalOccupancies: { some: {} } },
      select: { id: true },
    });
    for (const { id } of venues) {
      const released = await this.prisma.$transaction(async (tx) => {
        await lockExternalPos(tx, id);
        const venue = await tx.restaurant.findUniqueOrThrow({
          where: { id },
          select: {
            externalPosLastSyncAt: true,
            defaultReservationDurationMinutes: true,
          },
        });
        const limit = addMinutes(now, -venue.defaultReservationDurationMinutes);
        const { externalPosLastSyncAt: lastSyncAt } = venue;
        return lastSyncAt && lastSyncAt > limit
          ? []
          : releaseExternalTables(tx, id);
      });
      await this.notifier.notifyNow(id, released, 'POS_CLOSED');
    }
  }
}
