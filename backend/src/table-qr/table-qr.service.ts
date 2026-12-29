import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { toLocal } from '../common/local-time';
import { CheckInMethod, ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  addMinutes,
  CHECK_IN_EARLY_MINUTES,
} from '../reservations/reservation-rules';
import { ReservationsService } from '../reservations/reservations.service';
import {
  ScannedTableDto,
  TableCheckInDto,
  TableQrDto,
} from './dto/table-qr.dto';

const TOKEN_FORMAT = /^[0-9a-f]{32}$/;

const QR_FIELDS = {
  id: true,
  tableNumber: true,
  qrToken: true,
  zone: { select: { name: true } },
} as const;

/** Gost skenira nalepnicu na stolu i kodom potvrđuje da je stigao. */
@Injectable()
export class TableQrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reservations: ReservationsService,
  ) {}

  async scan(qrToken: string): Promise<ScannedTableDto> {
    const { tableNumber, zone, restaurant } = await this.findTable(qrToken);
    return {
      restaurantName: restaurant.name,
      restaurantSlug: restaurant.slug,
      zoneName: zone.name,
      tableNumber,
      enabled: restaurant.qrCheckInEnabled,
    };
  }

  async checkIn(qrToken: string, code: string): Promise<TableCheckInDto> {
    const { id, tableNumber, restaurant } = await this.findTable(qrToken);
    if (!restaurant.qrCheckInEnabled) {
      throw new ForbiddenException(
        'Lokal ne koristi potvrdu preko QR koda. Reci kod konobaru.',
      );
    }
    const now = new Date();
    const found = await this.reservations.lookUpCode(restaurant.id, code);
    if (!found) {
      throw new NotFoundException(
        'Kod nije ispravan. Proveri ga ili ga reci konobaru.',
      );
    }
    const { table, ...reservation } = found;
    if (reservation.status === ReservationStatus.NO_SHOW) {
      throw new ConflictException(
        'Rok za dolazak je istekao. Javi se konobaru, možda je sto još slobodan.',
      );
    }
    const opensAt = addMinutes(reservation.startTime, -CHECK_IN_EARLY_MINUTES);
    if (reservation.status === ReservationStatus.CONFIRMED && opensAt > now) {
      const { date, time } = toLocal(opensAt);
      throw new ConflictException(
        `Dolazak možeš da potvrdiš od ${time}` +
          (date === toLocal(now).date ? '.' : `, na dan rezervacije.`),
      );
    }
    if (reservation.tableId !== id) {
      throw new ConflictException(
        `Ovo je sto ${tableNumber}, a tvoja rezervacija je za sto ${table.tableNumber}.`,
      );
    }
    // Drugi dodir istog gosta nije greška.
    const seated =
      reservation.status === ReservationStatus.SEATED
        ? reservation
        : await this.reservations.checkIn(reservation, CheckInMethod.QR);
    return {
      restaurantName: restaurant.name,
      tableNumber,
      startTime: seated.startTime,
      endTime: seated.endTime,
      guestCount: seated.guestCount,
    };
  }

  async list(restaurantId: string): Promise<TableQrDto[]> {
    const tables = await this.prisma.restaurantTable.findMany({
      where: { restaurantId, archivedAt: null },
      select: QR_FIELDS,
      orderBy: { tableNumber: 'asc' },
    });
    return tables.map(toTableQr);
  }

  /** Nov kod za jedan sto, npr. kada je stara nalepnica odneta. */
  async regenerate(restaurantId: string, id: string): Promise<TableQrDto> {
    const [table] = await this.prisma.restaurantTable.updateManyAndReturn({
      where: { id, restaurantId, archivedAt: null },
      data: { qrToken: randomBytes(16).toString('hex') },
      select: QR_FIELDS,
    });
    if (!table) {
      throw new NotFoundException('Sto ne postoji u ovom lokalu');
    }
    return toTableQr(table);
  }

  private async findTable(qrToken: string) {
    const table = TOKEN_FORMAT.test(qrToken)
      ? await this.prisma.restaurantTable.findUnique({
          where: { qrToken, archivedAt: null },
          select: {
            id: true,
            tableNumber: true,
            zone: { select: { name: true } },
            restaurant: {
              select: {
                id: true,
                name: true,
                slug: true,
                qrCheckInEnabled: true,
              },
            },
          },
        })
      : null;
    if (!table) {
      throw new NotFoundException(
        'QR kod više ne važi. Reci konobaru kod svoje rezervacije.',
      );
    }
    return table;
  }
}

function toTableQr({
  id,
  zone,
  ...table
}: {
  id: string;
  tableNumber: number;
  qrToken: string;
  zone: { name: string };
}): TableQrDto {
  return { ...table, tableId: id, zoneName: zone.name };
}
