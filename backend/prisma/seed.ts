import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hash } from 'bcrypt';
import { addMissingMenus } from './menu-data';
import { seedPassword } from './seed-password';
import { assertValidLayout } from '../src/floor-layout/layout-validation';
import {
  BookingMode,
  FixtureType,
  Prisma,
  PrismaClient,
  ReservationStatus,
  TableShape,
  UserRole,
  VenueType,
} from '../src/generated/prisma/client';
import { checkOpeningHours } from '../src/reservations/opening-hours';
import { newReservationCode } from '../src/reservations/reservation-code';
import { BLOCKING_STATUSES } from '../src/reservations/reservation-rules';

const TIME_ZONE = 'Europe/Belgrade';
const BCRYPT_ROUNDS = 10;

/** Ove lozinke važe samo za lokalnu bazu; vidi seed-password.ts. */
const TEST_USERS = [
  {
    email: 'admin@tableflow.rs',
    password: 'Admin123!',
    name: 'Test Admin',
    role: UserRole.ADMIN,
    restaurantSlug: 'kafana-stara-srbija',
  },
  {
    email: 'osoblje.kafana@tableflow.rs',
    password: 'Osoblje123!',
    name: 'Osoblje Kafana',
    role: UserRole.STAFF,
    restaurantSlug: 'kafana-stara-srbija',
  },
  {
    email: 'osoblje.terasa@tableflow.rs',
    password: 'Osoblje123!',
    name: 'Osoblje Terasa',
    role: UserRole.STAFF,
    restaurantSlug: 'bistro-terasa',
  },
  {
    email: 'admin.kafeterija@tableflow.rs',
    password: 'Admin123!',
    name: 'Admin Kafeterija',
    role: UserRole.ADMIN,
    restaurantSlug: 'kafeterija-trg',
  },
];

interface TableSeed {
  tableNumber: number;
  capacity: number;
  shape: TableShape;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

interface FixtureSeed {
  /** Fiksan ID, kao i kod rezervacija. */
  id: string;
  type: FixtureType;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

interface ZoneSeed {
  name: string;
  fixtures: FixtureSeed[];
  tables: TableSeed[];
}

interface ReservationSeed {
  /** Fiksan ID: ponovni seed ažurira isti red umesto da pravi nov. */
  id: string;
  tableNumber: number;
  /** "HH:mm" danas, po beogradskom vremenu. */
  start: string;
  end: string;
  guestCount: number;
  guestName: string;
  guestPhone: string | null;
  status: ReservationStatus;
}

/** Gost koji sedi u trenutku pokretanja, da prikaz uživo ima šta da pokaže. */
interface SeatedNowSeed {
  id: string;
  tableNumber: number;
  minutesAgo: number;
  minutesLeft: number;
  guestCount: number;
}

interface RestaurantSeed {
  slug: string;
  name: string;
  description: string;
  address: string;
  city: string;
  openingTime: string;
  closingTime: string;
  imageUrl: string;
  venueType?: VenueType;
  bookingMode?: BookingMode;
  defaultReservationDurationMinutes?: number;
  zones: ZoneSeed[];
  reservations: ReservationSeed[];
  seatedNow?: SeatedNowSeed[];
}

function round(
  tableNumber: number,
  capacity: number,
  x: number,
  y: number,
  diameter: number,
): TableSeed {
  return {
    tableNumber,
    capacity,
    shape: TableShape.ROUND,
    x,
    y,
    width: diameter,
    height: diameter,
    rotation: 0,
  };
}

function rect(
  tableNumber: number,
  capacity: number,
  x: number,
  y: number,
  width: number,
  height: number,
  rotation = 0,
): TableSeed {
  return {
    tableNumber,
    capacity,
    shape: TableShape.RECTANGLE,
    x,
    y,
    width,
    height,
    rotation,
  };
}

function fixture(
  idSuffix: number,
  type: FixtureType,
  label: string,
  [x, y, width, height]: [number, number, number, number],
): FixtureSeed {
  const id = `00000000-0000-4000-8000-${String(idSuffix).padStart(12, '0')}`;
  return { id, type, label, x, y, width, height, rotation: 0 };
}

/** Unsplash dozvoljava besplatno korišćenje i direktan link. */
function unsplash(photo: string): string {
  return `https://images.unsplash.com/photo-${photo}?auto=format&fit=crop&w=1600&q=70`;
}

const restaurants: RestaurantSeed[] = [
  {
    slug: 'kafana-stara-srbija',
    name: 'Kafana Stara Srbija',
    description:
      'Tradicionalna srpska kuhinja, roštilj na ćumur i starogradska muzika.',
    address: 'Trg republike 12',
    city: 'Niš',
    openingTime: '09:00',
    closingTime: '00:00',
    imageUrl: unsplash('1552566626-52f8b828add9'),
    zones: [
      {
        name: 'Glavna sala',
        fixtures: [
          fixture(301, FixtureType.BAR, 'Šank', [740, 200, 40, 230]),
          fixture(302, FixtureType.ENTRANCE, 'Ulaz', [340, 480, 100, 20]),
          fixture(303, FixtureType.WALL, '', [20, 220, 170, 10]),
          fixture(304, FixtureType.RESTROOM, 'Toalet', [20, 440, 100, 40]),
        ],
        tables: [
          round(1, 2, 60, 60, 70),
          round(2, 4, 225, 50, 90),
          rect(3, 6, 420, 55, 150, 80),
          round(4, 2, 670, 60, 70),
          rect(5, 8, 80, 310, 200, 90),
          rect(6, 6, 480, 310, 160, 90),
        ],
      },
      {
        name: 'Bašta',
        fixtures: [
          fixture(311, FixtureType.BAR, 'Letnji šank', [300, 200, 200, 40]),
          fixture(312, FixtureType.ENTRANCE, 'Ulaz', [350, 480, 100, 20]),
        ],
        tables: [
          round(7, 4, 70, 60, 90),
          rect(8, 4, 330, 60, 110, 80),
          round(9, 4, 620, 60, 90),
          rect(10, 4, 80, 320, 90, 90, 45),
          rect(11, 8, 290, 325, 200, 80),
          round(12, 6, 610, 300, 110),
        ],
      },
    ],
    reservations: [
      {
        id: '00000000-0000-4000-8000-000000000101',
        tableNumber: 2,
        start: '12:00',
        end: '14:00',
        guestCount: 3,
        guestName: 'Milica Stojanović',
        guestPhone: '+381 60 000 0101',
        status: ReservationStatus.COMPLETED,
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        tableNumber: 6,
        start: '16:00',
        end: '18:00',
        guestCount: 5,
        guestName: 'Gost bez rezervacije',
        guestPhone: null,
        status: ReservationStatus.WALK_IN,
      },
      {
        id: '00000000-0000-4000-8000-000000000103',
        tableNumber: 5,
        start: '18:00',
        end: '20:00',
        guestCount: 8,
        guestName: 'Nikola Petrović',
        guestPhone: '+381 60 000 0103',
        status: ReservationStatus.CONFIRMED,
      },
      {
        id: '00000000-0000-4000-8000-000000000104',
        tableNumber: 5,
        start: '20:00',
        end: '22:00',
        guestCount: 7,
        guestName: 'Jelena Ilić',
        guestPhone: '+381 60 000 0104',
        status: ReservationStatus.CONFIRMED,
      },
      {
        id: '00000000-0000-4000-8000-000000000105',
        tableNumber: 9,
        start: '19:30',
        end: '21:30',
        guestCount: 4,
        guestName: 'Stefan Marković',
        guestPhone: '+381 60 000 0105',
        status: ReservationStatus.HELD,
      },
    ],
  },
  {
    slug: 'bistro-terasa',
    name: 'Bistro Terasa',
    description:
      'Moderan bistro sa sezonskim jelovnikom, domaćim vinima i terasom.',
    address: 'Kosančićev venac 8',
    city: 'Beograd',
    openingTime: '08:00',
    closingTime: '23:00',
    imageUrl: unsplash('1559339352-11d035aa65de'),
    zones: [
      {
        name: 'Glavna sala',
        fixtures: [
          fixture(321, FixtureType.BAR, 'Šank', [600, 290, 170, 40]),
          fixture(322, FixtureType.ENTRANCE, 'Ulaz', [360, 480, 100, 20]),
          fixture(323, FixtureType.WALL, '', [20, 210, 220, 10]),
          fixture(324, FixtureType.RESTROOM, 'Toalet', [680, 440, 100, 40]),
        ],
        tables: [
          rect(1, 2, 60, 55, 80, 70),
          rect(2, 2, 220, 55, 80, 70),
          round(3, 4, 390, 50, 90),
          rect(4, 6, 600, 60, 80, 150),
          round(5, 6, 90, 300, 110),
          rect(6, 8, 310, 320, 210, 85),
        ],
      },
      {
        name: 'Bašta',
        fixtures: [
          fixture(331, FixtureType.BAR, 'Bar na terasi', [740, 220, 40, 220]),
          fixture(332, FixtureType.ENTRANCE, 'Ulaz', [330, 480, 100, 20]),
        ],
        tables: [
          round(7, 2, 70, 70, 70),
          round(8, 2, 240, 70, 70),
          rect(9, 4, 440, 60, 90, 90, 45),
          round(10, 4, 650, 60, 90),
          rect(11, 6, 100, 320, 160, 80),
          round(12, 6, 480, 300, 110),
        ],
      },
    ],
    reservations: [
      {
        id: '00000000-0000-4000-8000-000000000201',
        tableNumber: 1,
        start: '09:00',
        end: '11:00',
        guestCount: 2,
        guestName: 'Ana Kovačević',
        guestPhone: '+381 60 000 0201',
        status: ReservationStatus.COMPLETED,
      },
      {
        id: '00000000-0000-4000-8000-000000000202',
        tableNumber: 3,
        start: '13:00',
        end: '15:00',
        guestCount: 4,
        guestName: 'Marko Đorđević',
        guestPhone: '+381 60 000 0202',
        status: ReservationStatus.CONFIRMED,
      },
      {
        id: '00000000-0000-4000-8000-000000000203',
        tableNumber: 12,
        start: '19:00',
        end: '21:00',
        guestCount: 6,
        guestName: 'Ivana Nikolić',
        guestPhone: '+381 60 000 0203',
        status: ReservationStatus.CONFIRMED,
      },
      {
        id: '00000000-0000-4000-8000-000000000204',
        tableNumber: 6,
        start: '20:00',
        end: '22:00',
        guestCount: 8,
        guestName: 'Luka Pavlović',
        guestPhone: '+381 60 000 0204',
        status: ReservationStatus.CANCELLED,
      },
    ],
  },
];

const reservationId = (idSuffix: number) =>
  `00000000-0000-4000-8000-${String(idSuffix).padStart(12, '0')}`;

restaurants.push({
  slug: 'kafeterija-trg',
  name: 'Kafeterija Trg',
  description:
    'Specialty kafa, domaći kolači i bašta sa pogledom na glavni gradski trg.',
  address: 'Trg kralja Milana 8',
  city: 'Niš',
  openingTime: '07:00',
  closingTime: '00:00',
  imageUrl: unsplash('1554118811-1e0d58224f24'),
  venueType: VenueType.CAFE,
  bookingMode: BookingMode.LIVE_ONLY,
  defaultReservationDurationMinutes: 60,
  zones: [
    {
      name: 'Sala',
      fixtures: [
        fixture(341, FixtureType.BAR, 'Šank', [250, 30, 300, 50]),
        fixture(342, FixtureType.ENTRANCE, 'Ulaz', [350, 480, 100, 20]),
        fixture(343, FixtureType.RESTROOM, 'Toalet', [680, 20, 100, 40]),
      ],
      tables: [
        round(1, 2, 80, 170, 70),
        round(2, 2, 250, 170, 70),
        round(3, 2, 430, 170, 70),
        rect(4, 4, 630, 160, 90, 90),
        rect(5, 6, 80, 340, 160, 80),
        round(6, 4, 580, 340, 90),
      ],
    },
    {
      name: 'Bašta',
      fixtures: [
        fixture(351, FixtureType.WALL, '', [100, 230, 600, 10]),
        fixture(352, FixtureType.ENTRANCE, 'Ulaz', [350, 480, 100, 20]),
      ],
      tables: [
        round(7, 2, 80, 80, 70),
        round(8, 4, 260, 70, 90),
        round(9, 4, 450, 70, 90),
        round(10, 2, 650, 80, 70),
        rect(11, 4, 140, 330, 90, 90),
        rect(12, 4, 560, 330, 90, 90),
      ],
    },
  ],
  reservations: [],
  seatedNow: [
    { tableNumber: 2, minutesAgo: 40, minutesLeft: 20, guestCount: 2 },
    { tableNumber: 5, minutesAgo: 15, minutesLeft: 45, guestCount: 5 },
    { tableNumber: 8, minutesAgo: 25, minutesLeft: 35, guestCount: 3 },
    { tableNumber: 9, minutesAgo: 50, minutesLeft: 40, guestCount: 4 },
    { tableNumber: 12, minutesAgo: 5, minutesLeft: 55, guestCount: 2 },
  ].map((guest, index) => ({ id: reservationId(401 + index), ...guest })),
});

function assertSeedLayout(restaurant: RestaurantSeed): void {
  for (const zone of restaurant.zones) {
    try {
      assertValidLayout(zone);
    } catch (error) {
      throw new Error(`${restaurant.name} / ${zone.name}`, { cause: error });
    }
  }
}

/** Pretvara današnje "HH:mm" u beogradskoj zoni u tačan trenutak (UTC). */
function todayAt(time: string, now: Date): Date {
  const localDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
  }).format(now);
  const asUtc = new Date(`${localDate}T${time}:00Z`);
  const offsetName = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    timeZoneName: 'longOffset',
  })
    .formatToParts(asUtc)
    .find((part) => part.type === 'timeZoneName')?.value;
  const offset = offsetName?.replace('GMT', '') || 'Z';
  return new Date(`${localDate}T${time}:00${offset}`);
}

/** `only`: slug jedinog lokala koji se upisuje; ostali se ne diraju. */
async function seed(
  prisma: PrismaClient,
  commonPassword: string | null,
  only?: string,
): Promise<void> {
  const selected = restaurants.filter(({ slug }) => !only || slug === only);
  if (selected.length === 0) {
    throw new Error(`Seed nema lokal "${only}"`);
  }
  selected.forEach(assertSeedLayout);

  const now = new Date();
  const users = await Promise.all(
    TEST_USERS.filter(({ restaurantSlug }) =>
      selected.some(({ slug }) => slug === restaurantSlug),
    ).map(async ({ password, ...user }) => ({
      ...user,
      passwordHash: await hash(commonPassword ?? password, BCRYPT_ROUNDS),
    })),
  );

  await prisma.$transaction(
    async (tx) => {
      for (const {
        zones,
        reservations,
        seatedNow = [],
        ...details
      } of selected) {
        const restaurant = await tx.restaurant.upsert({
          where: { slug: details.slug },
          create: details,
          update: details,
        });

        const tableIds = new Map<number, string>();
        for (const zoneSeed of zones) {
          const zoneKey = { restaurantId: restaurant.id, name: zoneSeed.name };
          const existingZone = await tx.floorZone.findFirst({
            where: { ...zoneKey, archivedAt: null },
          });
          // Nova verzija: otvoren editor ne sme da pregazi vraćen raspored.
          const zone = existingZone
            ? await tx.floorZone.update({
                where: { id: existingZone.id },
                data: { layoutVersion: { increment: 1 } },
              })
            : await tx.floorZone.create({ data: zoneKey });

          for (const { id, ...data } of zoneSeed.fixtures) {
            await tx.floorFixture.upsert({
              where: { id },
              create: { id, ...data, zoneId: zone.id },
              update: { ...data, zoneId: zone.id },
            });
          }

          for (const tableSeed of zoneSeed.tables) {
            const data = {
              ...tableSeed,
              zoneId: zone.id,
              restaurantId: restaurant.id,
            };
            const existingTable = await tx.restaurantTable.findFirst({
              where: {
                restaurantId: restaurant.id,
                tableNumber: tableSeed.tableNumber,
                archivedAt: null,
              },
            });
            const table = existingTable
              ? await tx.restaurantTable.update({
                  where: { id: existingTable.id },
                  data,
                })
              : await tx.restaurantTable.create({ data });
            tableIds.set(table.tableNumber, table.id);
          }
        }

        const seedIds = reservations.map(({ id }) => id);
        for (const reservation of reservations) {
          const { id, tableNumber, start, end, ...guest } = reservation;
          const tableId = tableIds.get(tableNumber);
          if (!tableId) {
            throw new Error(`${details.name}: ne postoji sto ${tableNumber}`);
          }
          const startTime = todayAt(start, now);
          const endTime = todayAt(end, now);

          // Ručno unete rezervacije imaju prednost nad test podacima.
          const conflict = BLOCKING_STATUSES.includes(guest.status)
            ? await tx.reservation.findFirst({
                where: {
                  id: { notIn: seedIds },
                  tableId,
                  status: { in: BLOCKING_STATUSES },
                  startTime: { lt: endTime },
                  endTime: { gt: startTime },
                },
              })
            : null;
          if (conflict) {
            console.warn(
              `${details.name}: sto ${tableNumber} je zauzet ${start}-${end}, preskačem test rezervaciju`,
            );
            continue;
          }

          const data = {
            ...guest,
            tableId,
            restaurantId: restaurant.id,
            startTime,
            endTime,
            expiresAt:
              guest.status === ReservationStatus.HELD
                ? new Date(now.getTime() + 10 * 60 * 1000)
                : null,
            // Kao pri potvrdi; već započete ostaju bez koda i bez roka.
            code:
              guest.status === ReservationStatus.CONFIRMED && startTime > now
                ? await freeCode(tx, restaurant.id)
                : null,
            arrivalDeadline: null,
            checkedInAt: null,
            checkInMethod: null,
          };
          await tx.reservation.upsert({
            where: { id },
            create: { id, ...data },
            update: data,
          });
        }

        for (const guest of seatedNow) {
          const { id, tableNumber, minutesAgo, minutesLeft, guestCount } =
            guest;
          const startTime = new Date(now.getTime() - minutesAgo * 60_000);
          const endTime = new Date(now.getTime() + minutesLeft * 60_000);
          const tableId = tableIds.get(tableNumber);
          if (!tableId) {
            throw new Error(`${details.name}: ne postoji sto ${tableNumber}`);
          }
          const taken = await tx.reservation.findFirst({
            where: {
              id: { not: id },
              tableId,
              status: { in: BLOCKING_STATUSES },
              startTime: { lt: endTime },
              endTime: { gt: startTime },
            },
          });
          const closed = checkOpeningHours(
            { lastSeatingTime: null, ...details },
            startTime,
            endTime,
          );
          if (taken || closed) {
            console.warn(
              `${details.name}: preskačem gosta za stolom ${tableNumber}`,
            );
            continue;
          }
          const data = {
            tableId,
            restaurantId: restaurant.id,
            guestCount,
            startTime,
            endTime,
            status: ReservationStatus.WALK_IN,
            isWalkIn: true,
            expiresAt: null,
          };
          await tx.reservation.upsert({
            where: { id },
            create: { id, ...data },
            update: data,
          });
        }
      }

      for (const { restaurantSlug, email, ...details } of users) {
        const { id: restaurantId } = await tx.restaurant.findUniqueOrThrow({
          where: { slug: restaurantSlug },
        });
        const user = { ...details, restaurantId, deactivatedAt: null };
        await tx.user.upsert({
          where: { email },
          create: { email, ...user },
          update: user,
        });
      }

      await addMissingMenus(tx, only);
    },
    { timeout: 30_000 },
  );

  console.log(
    `Seed završen: ${await prisma.restaurant.count()} lokala, ` +
      `${await prisma.floorZone.count()} zona, ` +
      `${await prisma.restaurantTable.count()} stolova, ` +
      `${await prisma.reservation.count()} rezervacija, ` +
      `${await prisma.user.count()} korisnika.`,
  );
}

async function freeCode(
  tx: Prisma.TransactionClient,
  restaurantId: string,
): Promise<string> {
  for (;;) {
    const code = newReservationCode();
    if (!(await tx.reservation.count({ where: { restaurantId, code } }))) {
      return code;
    }
  }
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL nije podešen (vidi .env.example)');
  }

  const password = seedPassword(process.env);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    await seed(prisma, password, process.env.SEED_ONLY);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
