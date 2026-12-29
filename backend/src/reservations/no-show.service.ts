import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type { Reservation } from '../generated/prisma/client';
import { ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import { arrivalDeadlineOf } from './arrival-window';
import { findOpenOrder } from './reservations.service';

const CHECK_INTERVAL_MS = 30_000;

/** Oslobađa stolove gostiju koji nisu stigli u roku koji je lokal odredio. */
@Injectable()
export class NoShowService {
  private readonly logger = new Logger(NoShowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: TableStatusNotifier,
  ) {}

  @Interval(CHECK_INTERVAL_MS)
  async check(): Promise<void> {
    try {
      const released = await this.releaseOverdue();
      if (released.length > 0) {
        this.logger.log(`Gosti koji nisu stigli: ${released.length}`);
      }
    } catch (error) {
      this.logFailure(error);
    }
  }

  async releaseOverdue(): Promise<Reservation[]> {
    const started = await this.prisma.reservation.findMany({
      where: {
        status: ReservationStatus.CONFIRMED,
        startTime: { lte: new Date() },
        // Rezervacije od pre uvođenja koda ostaju kakve jesu.
        code: { not: null },
        restaurant: { noShowGraceMinutes: { not: null } },
      },
      include: { restaurant: { select: { noShowGraceMinutes: true } } },
    });
    const released: Reservation[] = [];
    for (const { restaurant, ...reservation } of started) {
      if (!isOverdue(reservation, restaurant.noShowGraceMinutes)) {
        continue;
      }
      try {
        const changed = await this.release(reservation);
        if (changed) {
          released.push(changed);
          await this.notifier.notify(changed, 'NO_SHOW');
        }
      } catch (error) {
        // Jedna rezervacija ne sme da zadrži sve ostale.
        this.logFailure(error);
      }
    }
    return released;
  }

  private release({ id, tableId }: Reservation): Promise<Reservation | null> {
    return this.prisma.$transaction(async (tx) => {
      // Isti red zaključava i upis dolaska, pa uspeva samo jedno od to dvoje.
      await tx.$queryRaw`
        SELECT "id" FROM "RestaurantTable"
        WHERE "id" = ${tableId}::uuid FOR UPDATE`;
      // Račun pre roka: naplata u istom upisu zatvara račun i produžava rok.
      if (await findOpenOrder(tx, tableId)) {
        return null;
      }
      const current = await tx.reservation.findUniqueOrThrow({
        where: { id },
        include: { restaurant: { select: { noShowGraceMinutes: true } } },
      });
      if (
        current.tableId !== tableId ||
        current.status !== ReservationStatus.CONFIRMED ||
        !isOverdue(current, current.restaurant.noShowGraceMinutes)
      ) {
        return null;
      }
      const [released] = await tx.reservation.updateManyAndReturn({
        where: { id, status: ReservationStatus.CONFIRMED },
        data: { status: ReservationStatus.NO_SHOW },
      });
      return released ?? null;
    });
  }

  private logFailure(error: unknown): void {
    this.logger.error(
      'Oslobađanje stola posle isteka roka nije uspelo',
      error instanceof Error ? error.stack : String(error),
    );
  }
}

function isOverdue(reservation: Reservation, grace: number | null): boolean {
  const deadline = arrivalDeadlineOf(reservation, grace);
  return deadline !== null && deadline <= new Date();
}
