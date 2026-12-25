import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type { Prisma, Reservation } from '../generated/prisma/client';
import { ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';

const CLEANUP_INTERVAL_MS = 30_000;

export interface ExpiryScope {
  id?: string;
  tableId?: string;
  restaurantId?: string;
}

@Injectable()
export class ReservationExpiryService {
  private readonly logger = new Logger(ReservationExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: TableStatusNotifier,
  ) {}

  @Interval(CLEANUP_INTERVAL_MS)
  async cleanUp(): Promise<void> {
    try {
      const expired = await this.expire({});
      if (expired.length > 0) {
        this.logger.log(`Oslobođeno isteklih rezervacija: ${expired.length}`);
      }
    } catch (error) {
      this.logger.error(
        'Čišćenje isteklih rezervacija nije uspelo',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Otkazuje istekle HELD rezervacije i javlja promenu klijentima. */
  async expire(scope: ExpiryScope): Promise<Reservation[]> {
    const expired = await this.cancelExpired(this.prisma, scope);
    await this.notifyExpired(expired);
    return expired;
  }

  /** Bez slanja događaja: unutar transakcije pozivalac javlja tek posle upisa. */
  cancelExpired(
    client: Prisma.TransactionClient,
    scope: ExpiryScope,
  ): Promise<Reservation[]> {
    return client.reservation.updateManyAndReturn({
      where: {
        ...scope,
        status: ReservationStatus.HELD,
        expiresAt: { lte: new Date() },
      },
      data: { status: ReservationStatus.CANCELLED },
    });
  }

  async notifyExpired(expired: Reservation[]): Promise<void> {
    await Promise.all(
      expired.map((reservation) =>
        this.notifier.notify(reservation, 'EXPIRED'),
      ),
    );
  }
}
