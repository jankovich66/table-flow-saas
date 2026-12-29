import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, Reservation } from '../generated/prisma/client';
import { PosMode, ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import { restartArrivalWindow } from '../reservations/arrival-window';
import {
  isPosFresh,
  lockExternalPos,
  releaseExternalTables,
} from '../reservations/external-occupancy';
import {
  addMinutes,
  GUARD_MINUTES,
  OPEN_ORDER_BLOCK_MINUTES,
  SEATED_STATUSES,
} from '../reservations/reservation-rules';
import { RestaurantsService } from '../restaurants/restaurants.service';
import {
  PosKeyDto,
  PosSyncDto,
  PosSyncResultDto,
} from './dto/pos-integration.dto';
import { hashPosKey, newPosKey } from './pos-key';

/** Manja razlika satova je kašnjenje mreže, a ne pogrešan sat računara. */
const CLOCK_TOLERANCE_MS = 60_000;

interface SyncChanges {
  applied: boolean;
  unknownTables: number[];
  opened: string[];
  closed: string[];
  released: Reservation[];
  wasSilent: boolean;
}

/**
 * Prima spisak otvorenih stolova iz postojeće kase i svodi bazu na njega. Kasa
 * uvek šalje celo stanje, pa sledeća poruka ispravlja sve što je propušteno.
 */
@Injectable()
export class PosIntegrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly restaurants: RestaurantsService,
    private readonly notifier: TableStatusNotifier,
    private readonly gateway: RealtimeGateway,
  ) {}

  async sync(restaurantId: string, dto: PosSyncDto): Promise<PosSyncResultDto> {
    const { opened, closed, released, wasSilent, ...result } =
      await this.prisma.$transaction((tx) =>
        this.reconcile(tx, restaurantId, dto),
      );
    await Promise.all([
      ...released.map((held) => this.notifier.notify(held, 'CANCELLED')),
      this.notifier.notifyNow(restaurantId, closed, 'POS_CLOSED'),
      this.notifier.notifyNow(restaurantId, opened, 'POS_OPENED'),
    ]);
    if (wasSilent) {
      // Sklanja oznaku da podatak kasni.
      this.gateway.emitRestaurantUpdated({ restaurantId });
    }
    return { ...result, ...(await this.floor(restaurantId)) };
  }

  /** Nov ključ odmah zamenjuje stari. */
  async createKey(restaurantId: string): Promise<PosKeyDto> {
    const key = newPosKey();
    await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: { externalPosKeyHash: hashPosKey(key) },
    });
    return { key };
  }

  /** Kasa bez ključa više ne drži nijedan sto. */
  async revokeKey(restaurantId: string): Promise<void> {
    const released = await this.prisma.$transaction(async (tx) => {
      await lockExternalPos(tx, restaurantId);
      const released = await releaseExternalTables(tx, restaurantId);
      await tx.restaurant.update({
        where: { id: restaurantId },
        data: {
          externalPosKeyHash: null,
          externalPosLastSyncAt: null,
          externalPosSession: null,
          externalPosSequence: 0,
        },
      });
      return released;
    });
    await this.notifier.notifyNow(restaurantId, released, 'POS_CLOSED');
    this.gateway.emitRestaurantUpdated({ restaurantId });
  }

  private async reconcile(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    { session, sequence, sentAt, openTables }: PosSyncDto,
  ): Promise<SyncChanges> {
    await lockExternalPos(tx, restaurantId);
    const venue = await tx.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      omit: { externalPosKeyHash: false },
    });
    if (venue.posMode !== PosMode.EXTERNAL || !venue.externalPosKeyHash) {
      throw new ConflictException(
        'Lokal koristi ugrađenu kasu. Vlasnik u podešavanjima može da izabere postojeću kasu.',
      );
    }
    const nothing: SyncChanges = {
      applied: false,
      unknownTables: [],
      opened: [],
      closed: [],
      released: [],
      wasSilent: false,
    };
    const outdated =
      venue.externalPosSession === session &&
      sequence <= venue.externalPosSequence;
    if (!openTables || outdated) {
      return nothing;
    }

    const now = new Date();
    const [tables, current] = await Promise.all([
      tx.restaurantTable.findMany({
        where: { restaurantId, archivedAt: null },
        select: { id: true, tableNumber: true },
      }),
      tx.externalTableOccupancy.findMany({ where: { restaurantId } }),
    ]);
    const idOf = new Map(tables.map((t) => [t.tableNumber, t.id]));
    const incoming = new Map<string, Date | null>();
    const unknown = new Set<number>();
    const shift = clockShift(sentAt, now);
    for (const { tableNumber, openedAt } of openTables) {
      const id = idOf.get(tableNumber);
      if (!id) {
        unknown.add(tableNumber);
        continue;
      }
      const time = openedAt
        ? Math.min(Date.parse(openedAt) + shift, now.getTime())
        : null;
      const known = incoming.get(id);
      // Više računa na istom stolu: gosti sede od prvog.
      const first = Math.min(time ?? Infinity, known?.getTime() ?? Infinity);
      incoming.set(id, first === Infinity ? null : new Date(first));
    }

    const before = new Map(current.map((o) => [o.tableId, o.openedAt]));
    const opened = [...incoming.keys()].filter((id) => !before.has(id));
    const closed = [...before.keys()].filter((id) => !incoming.has(id));
    await lockAll(tx, [...opened, ...closed]);

    for (const [tableId, openedAt] of incoming) {
      const saved = before.get(tableId);
      if (!saved) {
        await tx.externalTableOccupancy.create({
          data: { restaurantId, tableId, openedAt: openedAt ?? now },
        });
      } else if (openedAt && openedAt.getTime() !== saved.getTime()) {
        // Između dva javljanja je na istom stolu otvoren nov račun.
        await tx.externalTableOccupancy.updateMany({
          where: { tableId },
          data: { openedAt },
        });
      }
    }
    // Na sajtu neko upravo bira sto za koji su gosti već seli.
    const released = await tx.reservation.updateManyAndReturn({
      where: {
        tableId: { in: opened },
        status: ReservationStatus.HELD,
        startTime: { lt: addMinutes(now, OPEN_ORDER_BLOCK_MINUTES) },
      },
      data: { status: ReservationStatus.CANCELLED, expiresAt: null },
    });

    await tx.externalTableOccupancy.deleteMany({
      where: { tableId: { in: closed } },
    });
    await tx.reservation.updateMany({
      where: {
        tableId: { in: closed },
        status: { in: SEATED_STATUSES },
        startTime: { lte: now },
      },
      data: { status: ReservationStatus.COMPLETED },
    });
    for (const tableId of closed) {
      await restartArrivalWindow(tx, tableId);
    }

    await tx.restaurant.update({
      where: { id: restaurantId },
      data: {
        externalPosLastSyncAt: now,
        externalPosSession: session,
        externalPosSequence: sequence,
      },
    });
    return {
      applied: true,
      unknownTables: [...unknown].sort((a, b) => a - b),
      opened,
      closed,
      released,
      wasSilent: !isPosFresh(venue.externalPosLastSyncAt, now),
    };
  }

  /** Sala za prozor pored kase, bez podataka o gostima. */
  private async floor(
    restaurantId: string,
  ): Promise<
    Pick<PosSyncResultDto, 'serverTime' | 'restaurantName' | 'tables'>
  > {
    const now = new Date();
    const { slug } = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { slug: true },
    });
    const [{ restaurant, zones, tables }, waiting] = await Promise.all([
      this.restaurants.getAvailability(slug, {
        dateTime: now.toISOString(),
        durationMinutes: OPEN_ORDER_BLOCK_MINUTES,
      }),
      this.prisma.reservation.findMany({
        where: {
          restaurantId,
          status: ReservationStatus.CONFIRMED,
          endTime: { gt: now },
          startTime: { lt: addMinutes(now, GUARD_MINUTES) },
        },
        select: { tableId: true, startTime: true },
        orderBy: { startTime: 'desc' },
      }),
    ]);
    const zoneName = new Map(zones.map(({ id, name }) => [id, name]));
    // Opadajući redosled: za sto ostaje najranija rezervacija.
    const reservedAt = new Map(waiting.map((r) => [r.tableId, r.startTime]));
    return {
      serverTime: now,
      restaurantName: restaurant.name,
      tables: tables.map(({ id, zoneId, tableNumber, capacity, status }) => ({
        tableNumber,
        zoneName: zoneName.get(zoneId) ?? '',
        capacity,
        status,
        reservedAt: reservedAt.get(id) ?? null,
      })),
    };
  }
}

/** Računaru u lokalu možda ne radi sat kako treba. */
function clockShift(sentAt: string, now: Date): number {
  const difference = now.getTime() - Date.parse(sentAt);
  return Math.abs(difference) > CLOCK_TOLERANCE_MS ? difference : 0;
}

/** Isti redovi i isti redosled kao kod rezervacije, da se ne mešaju. */
async function lockAll(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await tx.$queryRaw`
    SELECT "id" FROM "RestaurantTable"
    WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
}
