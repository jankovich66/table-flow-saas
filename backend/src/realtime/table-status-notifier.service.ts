import { Injectable, Logger } from '@nestjs/common';
import type { Reservation } from '../generated/prisma/client';
import { OrderStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  addMinutes,
  BLOCKING_STATUSES,
  OPEN_ORDER_BLOCK_MINUTES,
} from '../reservations/reservation-rules';
import { computeLiveTableState } from '../reservations/table-status';
import { RealtimeGateway } from './realtime.gateway';
import { TableStatusChangeReason } from './table-status-changed.event';

/** Koliko unapred se traže rezervacije koje se nastavljaju na termin. */
export const CHAIN_LOOKAHEAD_MINUTES = 24 * 60;

@Injectable()
export class TableStatusNotifier {
  private readonly logger = new Logger(TableStatusNotifier.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
  ) {}

  /**
   * Zove se tek posle upisa u bazu. Status se čita iz baze, pa događaj uvek nosi
   * stvarno stanje. Greška pri slanju ne sme da obori već upisanu promenu.
   */
  async notify(
    reservation: Pick<
      Reservation,
      'restaurantId' | 'tableId' | 'startTime' | 'endTime'
    >,
    reason: TableStatusChangeReason,
  ): Promise<void> {
    const { restaurantId, tableId, startTime, endTime } = reservation;
    try {
      const [blocking, openOrders, occupancies] = await Promise.all([
        this.prisma.reservation.findMany({
          where: {
            tableId,
            status: { in: BLOCKING_STATUSES },
            endTime: { gt: startTime },
            startTime: { lt: addMinutes(endTime, CHAIN_LOOKAHEAD_MINUTES) },
          },
        }),
        this.prisma.tableOrder.count({
          where: { tableId, status: OrderStatus.OPEN },
        }),
        this.prisma.externalTableOccupancy.count({ where: { tableId } }),
      ]);
      const state = computeLiveTableState(
        blocking,
        { startTime, endTime },
        openOrders + occupancies > 0,
      );

      this.gateway.emitTableStatusChanged({
        restaurantId,
        tableId,
        status: state.status,
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
        occupiedUntil: state.occupiedUntil?.toISOString() ?? null,
        expiresAt: state.expiresAt?.toISOString() ?? null,
        reason,
      });
    } catch (error) {
      this.logger.error(
        `Slanje promene za sto ${tableId} nije uspelo`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Za stolove koje spoljna kasa otvara i zatvara; ona ne zna kraj boravka. */
  async notifyNow(
    restaurantId: string,
    tableIds: string[],
    reason: TableStatusChangeReason,
  ): Promise<void> {
    const startTime = new Date();
    const endTime = addMinutes(startTime, OPEN_ORDER_BLOCK_MINUTES);
    await Promise.all(
      tableIds.map((tableId) =>
        this.notify({ restaurantId, tableId, startTime, endTime }, reason),
      ),
    );
  }
}
