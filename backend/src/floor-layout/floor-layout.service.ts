import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Prisma } from '../generated/prisma/client';
import { OrderStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ReservationExpiryService } from '../reservations/reservation-expiry.service';
import { BLOCKING_STATUSES } from '../reservations/reservation-rules';
import { LayoutZoneDto, SaveLayoutDto } from './dto/floor-layout.dto';
import { assertValidLayout } from './layout-validation';

const ZONE_FIELDS = {
  id: true,
  name: true,
  layoutVersion: true,
  tables: {
    where: { archivedAt: null },
    orderBy: { tableNumber: 'asc' },
    select: {
      id: true,
      tableNumber: true,
      capacity: true,
      shape: true,
      x: true,
      y: true,
      width: true,
      height: true,
      rotation: true,
    },
  },
  fixtures: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      type: true,
      label: true,
      x: true,
      y: true,
      width: true,
      height: true,
      rotation: true,
    },
  },
} satisfies Prisma.FloorZoneSelect;

interface LockedZone {
  layoutVersion: number;
}

interface LockedTable {
  id: string;
  tableNumber: number;
}

@Injectable()
export class FloorLayoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
    private readonly expiry: ReservationExpiryService,
  ) {}

  getLayout(restaurantId: string): Promise<LayoutZoneDto[]> {
    return this.prisma.floorZone.findMany({
      where: { restaurantId, archivedAt: null },
      select: ZONE_FIELDS,
      orderBy: { name: 'asc' },
    });
  }

  async createZone(restaurantId: string, name: string): Promise<LayoutZoneDto> {
    const taken = new ConflictException(`Zona „${name}“ već postoji`);
    const existing = await this.prisma.floorZone.findFirst({
      where: {
        restaurantId,
        archivedAt: null,
        name: { equals: name, mode: 'insensitive' },
      },
    });
    if (existing) {
      throw taken;
    }
    try {
      const zone = await this.prisma.floorZone.create({
        data: { restaurantId, name },
        select: ZONE_FIELDS,
      });
      this.gateway.emitFloorLayoutUpdated({ restaurantId, zoneId: zone.id });
      return zone;
    } catch (error) {
      throw isUniqueViolation(error) ? taken : error;
    }
  }

  async deleteZone(restaurantId: string, zoneId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockZone(tx, restaurantId, zoneId);
      const tables = await tx.restaurantTable.count({
        where: { zoneId, archivedAt: null },
      });
      if (tables > 0) {
        throw new ConflictException(
          'Zona može da se obriše tek kada u njoj nema stolova',
        );
      }
      await tx.floorZone.update({
        where: { id: zoneId },
        data: { archivedAt: new Date() },
      });
    });
    this.gateway.emitFloorLayoutUpdated({ restaurantId, zoneId });
  }

  async saveLayout(
    restaurantId: string,
    zoneId: string,
    dto: SaveLayoutDto,
  ): Promise<LayoutZoneDto> {
    assertValidLayout(dto);
    // Istekla zaključavanja ne smeju da spreče brisanje stola.
    await this.expiry.expire({ restaurantId });

    try {
      const zone = await this.prisma.$transaction((tx) =>
        this.applyLayout(tx, restaurantId, zoneId, dto),
      );
      this.gateway.emitFloorLayoutUpdated({ restaurantId, zoneId });
      return zone;
    } catch (error) {
      // Druga zona je istovremeno uzela isti broj stola.
      throw isUniqueViolation(error)
        ? new ConflictException('Broj stola je zauzet u drugoj zoni')
        : error;
    }
  }

  private async applyLayout(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    zoneId: string,
    { version, tables, deletedIds, fixtures }: SaveLayoutDto,
  ): Promise<LayoutZoneDto> {
    const { layoutVersion } = await lockZone(tx, restaurantId, zoneId);
    // Isti redovi koje zaključava i rezervacija, pa se te dve radnje ne mešaju.
    const current = await tx.$queryRaw<LockedTable[]>`
      SELECT "id", "tableNumber" FROM "RestaurantTable"
      WHERE "zoneId" = ${zoneId}::uuid AND "archivedAt" IS NULL
      ORDER BY "id"
      FOR UPDATE`;

    const kept = tables.flatMap((t) => t.id ?? []);
    const sent = [...kept, ...deletedIds].sort();
    const existing = current.map((t) => t.id).sort();
    if (
      version !== layoutVersion ||
      sent.length !== existing.length ||
      sent.some((id, i) => id !== existing[i])
    ) {
      throw staleLayout();
    }

    await this.assertNumbersFree(tx, restaurantId, zoneId, tables);
    await this.assertReservationsFit(tx, { tables, deletedIds, current });

    const now = new Date();
    await tx.restaurantTable.updateMany({
      where: { id: { in: deletedIds } },
      data: { archivedAt: now },
    });
    // Privremeno negativni brojevi omogućavaju da dva stola zamene brojeve.
    await tx.restaurantTable.updateMany({
      where: { id: { in: kept } },
      data: { tableNumber: { multiply: -1 } },
    });
    for (const { id, ...data } of tables) {
      if (id) {
        await tx.restaurantTable.update({ where: { id }, data });
      } else {
        await tx.restaurantTable.create({
          data: { ...data, zoneId, restaurantId },
        });
      }
    }
    await this.saveFixtures(tx, zoneId, fixtures);
    return tx.floorZone.update({
      where: { id: zoneId },
      data: { layoutVersion: { increment: 1 } },
      select: ZONE_FIELDS,
    });
  }

  /** Elementi nemaju istoriju, pa se izostavljeni zaista brišu. */
  private async saveFixtures(
    tx: Prisma.TransactionClient,
    zoneId: string,
    fixtures: SaveLayoutDto['fixtures'],
  ): Promise<void> {
    await tx.floorFixture.deleteMany({
      where: { zoneId, id: { notIn: fixtures.flatMap((f) => f.id ?? []) } },
    });
    for (const { id, ...data } of fixtures) {
      if (id) {
        const { count } = await tx.floorFixture.updateMany({
          where: { id, zoneId },
          data,
        });
        if (count === 0) {
          throw staleLayout();
        }
      } else {
        await tx.floorFixture.create({ data: { ...data, zoneId } });
      }
    }
  }

  private async assertNumbersFree(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    zoneId: string,
    tables: SaveLayoutDto['tables'],
  ): Promise<void> {
    const taken = await tx.restaurantTable.findMany({
      where: {
        restaurantId,
        zoneId: { not: zoneId },
        archivedAt: null,
        tableNumber: { in: tables.map((t) => t.tableNumber) },
      },
      select: { tableNumber: true, zone: { select: { name: true } } },
    });
    if (taken.length > 0) {
      const list = taken.map((t) => `${t.tableNumber} (${t.zone.name})`);
      throw new ConflictException(
        `Broj stola već postoji u drugoj zoni: ${list.join(', ')}`,
      );
    }
  }

  private async assertReservationsFit(
    tx: Prisma.TransactionClient,
    {
      tables,
      deletedIds,
      current,
    }: Pick<SaveLayoutDto, 'tables' | 'deletedIds'> & {
      current: LockedTable[];
    },
  ): Promise<void> {
    const reservations = await tx.reservation.findMany({
      where: {
        tableId: { in: current.map((t) => t.id) },
        status: { in: BLOCKING_STATUSES },
        endTime: { gt: new Date() },
      },
      select: { tableId: true, guestCount: true },
    });
    const numberOf = (ids: Set<string>) =>
      current
        .filter((t) => ids.has(t.id))
        .map((t) => t.tableNumber)
        .sort((a, b) => a - b)
        .join(', ');

    const orders = await tx.tableOrder.findMany({
      where: { tableId: { in: deletedIds }, status: OrderStatus.OPEN },
      select: { tableId: true },
    });
    if (orders.length > 0) {
      throw new ConflictException(
        `Sto ima otvoren račun i ne može da se obriše: ${numberOf(new Set(orders.map((o) => o.tableId)))}`,
      );
    }

    const external = await tx.externalTableOccupancy.findMany({
      where: { tableId: { in: deletedIds } },
    });
    if (external.length > 0) {
      throw new ConflictException(
        `Sto je otvoren u kasi lokala i ne može da se obriše: ${numberOf(new Set(external.map((o) => o.tableId)))}`,
      );
    }

    const reserved = new Set(
      reservations
        .map((r) => r.tableId)
        .filter((id) => deletedIds.includes(id)),
    );
    if (reserved.size > 0) {
      throw new ConflictException(
        `Sto ima aktivnu ili buduću rezervaciju i ne može da se obriše: ${numberOf(reserved)}`,
      );
    }

    const capacity = new Map(tables.map((t) => [t.id, t.capacity]));
    const tooSmall = new Set(
      reservations
        .filter((r) => r.guestCount > (capacity.get(r.tableId) ?? Infinity))
        .map((r) => r.tableId),
    );
    if (tooSmall.size > 0) {
      throw new ConflictException(
        `Novi broj mesta je manji od broja gostiju u rezervaciji za sto: ${numberOf(tooSmall)}`,
      );
    }
  }
}

function staleLayout(): ConflictException {
  return new ConflictException(
    'Raspored je u međuvremenu promenjen. Učitaj ga ponovo.',
  );
}

async function lockZone(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  zoneId: string,
): Promise<LockedZone> {
  const [zone] = await tx.$queryRaw<LockedZone[]>`
    SELECT "layoutVersion" FROM "FloorZone"
    WHERE "id" = ${zoneId}::uuid
      AND "restaurantId" = ${restaurantId}::uuid
      AND "archivedAt" IS NULL
    FOR UPDATE`;
  if (!zone) {
    throw new NotFoundException('Zona ne postoji');
  }
  return zone;
}
