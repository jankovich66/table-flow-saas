import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays, toInstant, toLocal } from '../src/common/local-time';
import {
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import type { RestaurantDto } from '../src/restaurants/dto/restaurant.dto';

const DAY = addDays(toLocal(new Date()).date, 30);
const at = (time: string) => toInstant({ date: DAY, time });
const LIVE_MESSAGE =
  'Ovaj lokal ne prima rezervacije. Dođi i zauzmi slobodan sto.';

interface Venue {
  id: string;
  tableId: string;
  admin: { Authorization: string };
  staff: { Authorization: string };
}

describe('Podešavanja lokala (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let venue: Venue;
  let other: Venue;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    const [{ name }] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    if (name !== 'table_flow_test') {
      throw new Error(`Testovi ne smeju da brišu bazu ${name}`);
    }
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE "Restaurant", "User" CASCADE`;
    venue = await createVenue('prvi');
    other = await createVenue('drugi');
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(() => app.close());

  /** Radi non-stop, da walk-in prolazi u svako doba. */
  async function createVenue(slug: string): Promise<Venue> {
    const { id, zones } = await prisma.restaurant.create({
      data: {
        name: slug,
        slug,
        description: 'Opis',
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '00:00',
        closingTime: '00:00',
        zones: { create: { name: 'Sala' } },
      },
      include: { zones: true },
    });
    const table = await prisma.restaurantTable.create({
      data: {
        tableNumber: 1,
        capacity: 4,
        shape: TableShape.ROUND,
        x: 50,
        y: 50,
        width: 90,
        height: 90,
        zoneId: zones[0].id,
        restaurantId: id,
      },
    });
    const login = async (role: UserRole) => {
      const user = await prisma.user.create({
        data: {
          email: `${role}-${slug}@test.rs`,
          name: 'Radnik',
          passwordHash: 'ne-koristi-se',
          role,
          restaurantId: id,
        },
      });
      const token = app
        .get(JwtService, { strict: false })
        .sign({ sub: user.id });
      return { Authorization: `Bearer ${token}` };
    };
    return {
      id,
      tableId: table.id,
      admin: await login(UserRole.ADMIN),
      staff: await login(UserRole.STAFF),
    };
  }

  const http = () => request(app.getHttpServer());
  const patch = (data: Record<string, unknown>, auth = venue.admin) =>
    http().patch('/restaurants/my').set(auth).send(data);
  const hold = () =>
    http()
      .post('/reservations/hold')
      .send({
        restaurantId: venue.id,
        tableId: venue.tableId,
        startTime: at('12:00').toISOString(),
        guestCount: 2,
      });
  const confirm = (id: string) =>
    http()
      .post(`/reservations/${id}/confirm`)
      .send({ guestName: 'Ana', guestPhone: '+381601234567', guestCount: 2 });
  const idOf = (response: { body: unknown }) =>
    (response.body as { id: string }).id;
  const messageOf = (response: { body: unknown }) =>
    (response.body as { message: unknown }).message;
  const statusOf = async (id: string) =>
    (await prisma.reservation.findUniqueOrThrow({ where: { id } })).status;

  it('dozvoljava samo administratoru, i samo za njegov lokal', async () => {
    await http().get('/restaurants/my').expect(401);
    await http().patch('/restaurants/my').send({ name: 'X' }).expect(401);
    await http().get('/restaurants/my').set(venue.staff).expect(403);
    await patch({ name: 'X' }, venue.staff).expect(403);
    await patch({ id: other.id, name: 'X' }).expect(400);

    await patch({ name: 'Novi naziv' }).expect(200);
    const [mine, theirs] = await Promise.all(
      [venue, other].map(({ admin }) =>
        http().get('/restaurants/my').set(admin).expect(200),
      ),
    );
    expect(mine.body).toMatchObject({ name: 'Novi naziv', slug: 'prvi' });
    expect(theirs.body).toMatchObject({ name: 'drugi' });
  });

  it('menja sva poslata polja, a ostala ne dira', async () => {
    const changes = {
      name: 'Kafe Trg',
      city: 'Beograd',
      address: 'Trg 2',
      description: 'Novo',
      openingTime: '18:00',
      closingTime: '02:00',
      lastSeatingTime: '01:00',
      defaultReservationDurationMinutes: 60,
      imageUrl: 'https://example.com/a.jpg',
      venueType: 'CAFE',
      bookingMode: 'LIVE_ONLY',
    };
    const all = await patch(changes).expect(200);
    expect(all.body).toMatchObject(changes);
    const cleared = await patch({
      description: '',
      lastSeatingTime: null,
      imageUrl: null,
    }).expect(200);
    expect(cleared.body).toMatchObject({
      ...changes,
      description: null,
      lastSeatingTime: null,
      imageUrl: null,
    });
  });

  it.each([
    { name: '  ' },
    { name: null },
    { openingTime: null },
    { openingTime: '9:00' },
    { defaultReservationDurationMinutes: null },
    { defaultReservationDurationMinutes: 10 },
    { venueType: null },
    { venueType: 'BAR' },
    { bookingMode: null },
    { imageUrl: 'http://example.com/a.jpg' },
    { slug: 'drugi' },
    // Pojedinačno ispravno, ali se ne slaže sa ostalim podešavanjima.
    { openingTime: '22:30' },
    { closingTime: '09:00', openingTime: '08:00' },
    { openingTime: '09:00', closingTime: '17:00', lastSeatingTime: '18:00' },
  ])('odbija %j i ništa ne menja', async (change) => {
    const before = await prisma.restaurant.findUnique({
      where: { id: venue.id },
    });
    await patch(change).expect(400);
    expect(
      await prisma.restaurant.findUnique({ where: { id: venue.id } }),
    ).toEqual(before);
  });

  it('novo radno vreme važi odmah i broji rezervacije koje ne staju', async () => {
    for (const time of ['12:00', '20:00']) {
      await prisma.reservation.create({
        data: {
          restaurantId: venue.id,
          tableId: venue.tableId,
          guestCount: 2,
          startTime: at(time),
          endTime: new Date(at(time).getTime() + 7_200_000),
          status: ReservationStatus.CONFIRMED,
        },
      });
    }
    const { body } = (await patch({
      openingTime: '14:00',
      closingTime: '22:00',
    }).expect(200)) as { body: unknown };
    expect(body).toMatchObject({
      upcomingReservations: 2,
      upcomingOutsideHours: 1,
    });
    await hold().expect(400);
  });

  it('filtrira po vrsti lokala', async () => {
    await patch({ venueType: 'CAFE' }).expect(200);
    const slugs = async (query: Record<string, string>) => {
      const response = await http()
        .get('/restaurants')
        .query(query)
        .expect(200);
      return (response.body as RestaurantDto[]).map(({ slug }) => slug);
    };
    expect(await slugs({})).toEqual(['drugi', 'prvi']);
    expect(await slugs({ venueType: 'CAFE' })).toEqual(['prvi']);
    expect(await slugs({ venueType: 'RESTAURANT' })).toEqual(['drugi']);
    await http().get('/restaurants').query({ venueType: 'X' }).expect(400);
  });

  it('LIVE_ONLY odbija rezervacije, a osoblje radi normalno', async () => {
    await patch({ bookingMode: 'LIVE_ONLY' }).expect(200);
    const refused = await hold().expect(409);
    expect(messageOf(refused)).toBe(LIVE_MESSAGE);

    const seated = await http()
      .post('/reservations/walk-in')
      .set(venue.staff)
      .send({
        restaurantId: venue.id,
        tableId: venue.tableId,
        guestCount: 2,
        durationMinutes: 30,
      })
      .expect(201);
    const id = idOf(seated);
    await http()
      .post(`/reservations/${id}/extend`)
      .set(venue.staff)
      .send({ minutes: 30 })
      .expect(200);
    await http()
      .patch(`/reservations/${id}/status`)
      .set(venue.staff)
      .send({ status: 'COMPLETED' })
      .expect(200);

    await patch({ bookingMode: 'RESERVATIONS_AND_LIVE' }).expect(200);
    await hold().expect(201);
  });

  it('prelazak na LIVE_ONLY oslobađa zaključan sto i javlja sobi', async () => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
    });
    sockets.push(socket);
    const events: string[] = [];
    socket.onAny((name: string, event: { restaurantId: string }) => {
      events.push(`${name}:${event.restaurantId}`);
    });
    await socket.emitWithAck('joinRestaurant', { restaurantId: venue.id });

    const held = idOf(await hold().expect(201));
    events.length = 0;
    await patch({ name: 'Tuđa izmena' }, other.admin).expect(200);
    await patch({ bookingMode: 'LIVE_ONLY' }).expect(200);

    expect(await statusOf(held)).toBe('CANCELLED');
    const refused = await confirm(held).expect(409);
    expect(messageOf(refused)).toBe(LIVE_MESSAGE);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(events).toEqual([
      `tableStatusChanged:${venue.id}`,
      `restaurantUpdated:${venue.id}`,
    ]);
  });

  it('istovremeno zaključavanje ne preživi prelazak na LIVE_ONLY', async () => {
    for (let round = 0; round < 5; round++) {
      await patch({ bookingMode: 'RESERVATIONS_AND_LIVE' }).expect(200);
      await Promise.all([hold(), patch({ bookingMode: 'LIVE_ONLY' })]);
      expect(
        await prisma.reservation.count({
          where: { restaurantId: venue.id, status: ReservationStatus.HELD },
        }),
      ).toBe(0);
    }
  });
});
