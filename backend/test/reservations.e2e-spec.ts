import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import {
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import type { RoomAck } from '../src/realtime/realtime.gateway';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';
import type { ReservationDto } from '../src/reservations/dto/reservation.dto';
import { isOverlapError } from '../src/reservations/overlap-error';
import { ReservationExpiryService } from '../src/reservations/reservation-expiry.service';
import type {
  RestaurantAvailabilityDto,
  RestaurantDto,
} from '../src/restaurants/dto/restaurant.dto';

const HOUR = 3_600_000;
const GUEST = { guestName: 'Petar Petrović', guestPhone: '+381 60 000 0000' };
const SLUG = 'test-restoran';

type Json<T> = {
  [K in keyof T]: T[K] extends Date
    ? string
    : T[K] extends Date | null
      ? string | null
      : T[K];
};
type ReservationJson = Json<ReservationDto>;

describe('Rezervacije (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let restaurantId: string;
  let tableId: string;
  let startTime: string;
  let auth: { Authorization: string };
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
    const restaurant = await prisma.restaurant.create({
      data: {
        name: 'Test restoran',
        slug: SLUG,
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '09:00',
        closingTime: '23:00',
        zones: { create: { name: 'Glavna sala' } },
      },
      include: { zones: true },
    });
    restaurantId = restaurant.id;
    const table = await prisma.restaurantTable.create({
      data: {
        tableNumber: 1,
        capacity: 4,
        shape: TableShape.ROUND,
        x: 50,
        y: 50,
        width: 90,
        height: 90,
        zoneId: restaurant.zones[0].id,
        restaurantId,
      },
    });
    tableId = table.id;
    const staff = await prisma.user.create({
      data: {
        email: 'staff@test.rs',
        name: 'Osoblje',
        passwordHash: 'ne-koristi-se',
        role: UserRole.STAFF,
        restaurantId,
      },
    });
    const token = app
      .get(JwtService, { strict: false })
      .sign({ sub: staff.id });
    auth = { Authorization: `Bearer ${token}` };
    startTime = new Date(Date.now() + 24 * HOUR).toISOString();
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const hold = (overrides: Record<string, unknown> = {}) =>
    http()
      .post('/reservations/hold')
      .send({ restaurantId, tableId, startTime, guestCount: 2, ...overrides });

  const confirm = (id: string) =>
    http().post(`/reservations/${id}/confirm`).send(GUEST);

  async function createHold(): Promise<ReservationJson> {
    const response = await hold().expect(201);
    return response.body as ReservationJson;
  }

  async function tableState(dateTime = startTime) {
    const response = await http()
      .get(`/restaurants/${SLUG}/availability`)
      .query({ dateTime })
      .expect(200);
    return (response.body as RestaurantAvailabilityDto).tables[0];
  }

  const makeExpired = (id: string) =>
    prisma.reservation.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

  /** Prijavljuje klijenta u sobu i skuplja primljene događaje. */
  async function listen(payload: Record<string, unknown>) {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
    });
    sockets.push(socket);
    const events: TableStatusChangedEvent[] = [];
    socket.on('tableStatusChanged', (event: TableStatusChangedEvent) =>
      events.push(event),
    );
    const ack = (await socket
      .timeout(3000)
      .emitWithAck('joinRestaurant', payload)) as RoomAck;
    return { ack, events };
  }

  async function waitFor(condition: () => boolean): Promise<void> {
    const deadline = Date.now() + 3000;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error('Događaj nije stigao');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  describe('srećan put', () => {
    it('hold -> confirm -> cancelled menja status stola', async () => {
      expect((await tableState()).status).toBe('FREE');

      const held = await createHold();
      expect(held.status).toBe('HELD');
      const remaining = new Date(held.expiresAt ?? 0).getTime() - Date.now();
      expect(remaining).toBeGreaterThan(4.5 * 60_000);
      expect(remaining).toBeLessThanOrEqual(5 * 60_000);
      expect(await tableState()).toMatchObject({
        status: 'HELD',
        expiresAt: held.expiresAt,
        occupiedUntil: held.endTime,
      });

      const confirmed = await confirm(held.id).expect(200);
      expect(confirmed.body).toMatchObject({
        ...GUEST,
        status: 'CONFIRMED',
        expiresAt: null,
      });
      expect((await tableState()).status).toBe('RESERVED');

      const patch = (status: string) =>
        http()
          .patch(`/reservations/${held.id}/status`)
          .set(auth)
          .send({ status });
      // Gost koji nije stigao ne može da završi boravak.
      await patch('COMPLETED').expect(409);
      await patch('CANCELLED').expect(200);
      expect((await tableState()).status).toBe('FREE');
    });

    it('confirm menja broj osoba samo u okviru kapaciteta stola', async () => {
      const held = await createHold();
      const send = (guestCount: number) =>
        http()
          .post(`/reservations/${held.id}/confirm`)
          .send({ ...GUEST, guestCount });

      await send(5).expect(400);
      const confirmed = await send(4).expect(200);
      expect(confirmed.body).toMatchObject({
        guestCount: 4,
        status: 'CONFIRMED',
      });
    });

    it('walk-in odmah zauzima sto', async () => {
      await http()
        .post('/reservations/walk-in')
        .set(auth)
        .send({ restaurantId, tableId, guestCount: 2 })
        .expect(201);
      expect((await tableState(new Date().toISOString())).status).toBe(
        'OCCUPIED',
      );
      await http()
        .post('/reservations/walk-in')
        .set(auth)
        .send({ restaurantId, tableId, guestCount: 2 })
        .expect(409);
    });
  });

  describe('konflikt', () => {
    it('od pet istovremenih zahteva tačno jedan zaključava sto', async () => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => hold()),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
      expect(await prisma.reservation.count()).toBe(1);
    });

    it('odbija delimično preklapanje, a dozvoljava nastavak', async () => {
      const held = await createHold();
      const overlapping = new Date(
        new Date(startTime).getTime() + HOUR,
      ).toISOString();
      const response = await hold({ startTime: overlapping }).expect(409);
      expect(response.body).toMatchObject({
        conflict: { startTime: held.startTime, endTime: held.endTime },
      });
      await hold({ startTime: held.endTime }).expect(201);
    });

    it('walk-in pred rezervaciju prolazi samo sa kraćim trajanjem', async () => {
      await hold({
        startTime: new Date(Date.now() + HOUR).toISOString(),
      }).expect(201);
      const walkIn = { restaurantId, tableId, guestCount: 2 };
      await http()
        .post('/reservations/walk-in')
        .set(auth)
        .send(walkIn)
        .expect(409);
      await http()
        .post('/reservations/walk-in')
        .set(auth)
        .send({ ...walkIn, durationMinutes: 45 })
        .expect(201);
    });

    it('prepoznaje grešku ograničenja iz same baze', async () => {
      const held = await createHold();
      const error: unknown = await prisma.reservation
        .create({
          data: {
            restaurantId,
            tableId,
            startTime: held.startTime,
            endTime: held.endTime,
            guestCount: 2,
            status: ReservationStatus.CONFIRMED,
          },
        })
        .catch((reason: unknown) => reason);
      expect(isOverlapError(error)).toBe(true);
      expect(isOverlapError(new Error('nešto drugo'))).toBe(false);
    });
  });

  describe('istek HELD rezervacije', () => {
    it('istekla ne može da se potvrdi (410) i sto postaje slobodan', async () => {
      const held = await createHold();
      await makeExpired(held.id);

      await confirm(held.id).expect(410);
      await confirm(held.id).expect(410);
      expect((await tableState()).status).toBe('FREE');
    });

    it('availability označava istekle kao CANCELLED', async () => {
      const held = await createHold();
      await makeExpired(held.id);

      expect((await tableState()).status).toBe('FREE');
      const stored = await prisma.reservation.findUniqueOrThrow({
        where: { id: held.id },
      });
      expect(stored.status).toBe('CANCELLED');
    });

    it('novi hold preuzima sto sa isteklim zaključavanjem', async () => {
      const held = await createHold();
      await makeExpired(held.id);
      await hold().expect(201);
    });
  });

  describe('release', () => {
    it('gost oslobađa svoj hold bez prijave', async () => {
      const held = await createHold();
      await http().post(`/reservations/${held.id}/release`).expect(200);
      expect((await tableState()).status).toBe('FREE');
      await http().post(`/reservations/${held.id}/release`).expect(409);
    });

    it('ne može da otkaže potvrđenu rezervaciju', async () => {
      const held = await createHold();
      await confirm(held.id).expect(200);
      await http().post(`/reservations/${held.id}/release`).expect(409);
      expect((await tableState()).status).toBe('RESERVED');
    });
  });

  describe('provera ulaza', () => {
    it('odbija neispravne zahteve', async () => {
      await hold({ guestCount: 5 }).expect(400);
      await hold({ startTime: '2020-01-01T18:00:00Z' }).expect(400);
      await hold({ startTime: '2099-01-01T18:00:00' }).expect(400);
      await hold({ tableId: restaurantId }).expect(404);
      await http()
        .get(`/restaurants/${SLUG}/availability`)
        .query({ dateTime: 'sutra' })
        .expect(400);
      await http()
        .get('/restaurants/nema-ga/availability')
        .query({ dateTime: startTime })
        .expect(404);
    });

    it('odbija nedozvoljene promene statusa', async () => {
      const held = await createHold();
      const patch = (status: string) =>
        http()
          .patch(`/reservations/${held.id}/status`)
          .set(auth)
          .send({ status });
      await patch('CONFIRMED').expect(400);
      await patch('COMPLETED').expect(409);
      await patch('CANCELLED').expect(200);
      await confirm(held.id).expect(409);
    });
  });

  it('GET /restaurants filtrira po gradu i pretrazi', async () => {
    const list = async (query: Record<string, string>) => {
      const response = await http().get('/restaurants').query(query);
      return (response.body as RestaurantDto[]).map(({ slug }) => slug);
    };
    expect(await list({})).toEqual([SLUG]);
    expect(await list({ city: 'niš' })).toEqual([SLUG]);
    expect(await list({ city: 'Beograd' })).toEqual([]);
    expect(await list({ search: 'TEST' })).toEqual([SLUG]);
    expect(await list({ search: 'pica' })).toEqual([]);
  });

  describe('WebSocket', () => {
    it('šalje svaku promenu samo sobi tog restorana', async () => {
      const other = await prisma.restaurant.create({
        data: {
          name: 'Drugi',
          slug: 'drugi',
          address: 'Ulica 2',
          city: 'Beograd',
          openingTime: '09:00',
          closingTime: '23:00',
        },
      });
      const bySlug = await listen({ slug: SLUG });
      const outsider = await listen({ restaurantId: other.id });
      expect(bySlug.ack).toEqual({ ok: true, restaurantId });

      const held = await createHold();
      await confirm(held.id).expect(200);
      await http()
        .patch(`/reservations/${held.id}/status`)
        .set(auth)
        .send({ status: 'CANCELLED' })
        .expect(200);

      await waitFor(() => bySlug.events.length === 3);
      expect(bySlug.events.map((e) => [e.reason, e.status])).toEqual([
        ['HOLD', 'HELD'],
        ['CONFIRM', 'RESERVED'],
        ['CANCELLED', 'FREE'],
      ]);
      expect(bySlug.events[0]).toEqual({
        restaurantId,
        tableId,
        status: 'HELD',
        startTime: held.startTime,
        endTime: held.endTime,
        occupiedUntil: held.endTime,
        expiresAt: held.expiresAt,
        reason: 'HOLD',
      });
      expect(outsider.events).toEqual([]);
    });

    it('periodično čišćenje oslobađa sto i javlja klijentima', async () => {
      const held = await createHold();
      await makeExpired(held.id);
      const { events } = await listen({ restaurantId });

      await app.get(ReservationExpiryService).cleanUp();

      await waitFor(() => events.length === 1);
      expect(events[0]).toMatchObject({
        tableId,
        status: 'FREE',
        reason: 'EXPIRED',
      });
    });

    it('odbija prijavu u nepostojeći restoran', async () => {
      expect((await listen({ slug: 'nema-ga' })).ack.ok).toBe(false);
      expect((await listen({})).ack.ok).toBe(false);
    });
  });
});
