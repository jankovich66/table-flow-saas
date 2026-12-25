import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { Reservation } from '../src/generated/prisma/client';
import {
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';
import type { RestaurantAvailabilityDto } from '../src/restaurants/dto/restaurant.dto';

const MINUTE = 60_000;
const fromNow = (minutes: number) => new Date(Date.now() + minutes * MINUTE);

interface Place {
  restaurantId: string;
  tableId: string;
}

describe('Rad u smeni (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let place: Place;
  let auth: { Authorization: string };
  let events: TableStatusChangedEvent[];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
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
    place = await createPlace('moj');
    auth = await login(place.restaurantId);
    events = [];
    jest
      .spyOn(app.get(RealtimeGateway), 'emitTableStatusChanged')
      .mockImplementation((event) => void events.push(event));
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(() => app.close());

  async function createPlace(slug: string): Promise<Place> {
    const { id: restaurantId, zones } = await prisma.restaurant.create({
      data: {
        name: slug,
        slug,
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '09:00',
        closingTime: '23:00',
        zones: { create: { name: 'Sala' } },
      },
      include: { zones: true },
    });
    const { id: tableId } = await prisma.restaurantTable.create({
      data: {
        tableNumber: 1,
        capacity: 4,
        shape: TableShape.ROUND,
        x: 50,
        y: 50,
        width: 90,
        height: 90,
        zoneId: zones[0].id,
        restaurantId,
      },
    });
    return { restaurantId, tableId };
  }

  async function login(restaurantId: string) {
    const user = await prisma.user.create({
      data: {
        email: `${restaurantId}@test.rs`,
        name: 'Konobar',
        passwordHash: 'ne-koristi-se',
        role: UserRole.STAFF,
        restaurantId,
      },
    });
    const token = app.get(JwtService, { strict: false }).sign({ sub: user.id });
    return { Authorization: `Bearer ${token}` };
  }

  const reserve = (
    start: number,
    end: number,
    status: ReservationStatus = ReservationStatus.CONFIRMED,
  ): Promise<Reservation> =>
    prisma.reservation.create({
      data: {
        ...place,
        status,
        guestCount: 2,
        startTime: fromNow(start),
        endTime: fromNow(end),
        expiresAt: status === 'HELD' ? fromNow(5) : null,
      },
    });

  const http = () => request(app.getHttpServer());
  const setStatus = (id: string, status: string, headers = auth) =>
    http().patch(`/reservations/${id}/status`).set(headers).send({ status });
  const extend = (id: string, minutes: number, headers = auth) =>
    http().post(`/reservations/${id}/extend`).set(headers).send({ minutes });
  const walkIn = () =>
    http()
      .post('/reservations/walk-in')
      .set(auth)
      .send({ ...place, guestCount: 2, durationMinutes: 60 });
  const messageOf = (response: { body: unknown }) =>
    (response.body as { message: string }).message;

  async function statusNow(): Promise<string> {
    const response = await http()
      .get('/restaurants/moj/availability')
      .query({ dateTime: new Date().toISOString(), durationMinutes: 15 })
      .expect(200);
    return (response.body as RestaurantAvailabilityDto).tables[0].status;
  }

  describe('check-in', () => {
    it('zauzima sto, a završetak ga oslobađa', async () => {
      const { id, startTime } = await reserve(-10, 110);
      expect(await statusNow()).toBe('RESERVED');

      const response = await setStatus(id, 'SEATED').expect(200);
      expect(response.body).toMatchObject({
        status: 'SEATED',
        startTime: startTime.toISOString(),
      });
      expect(await statusNow()).toBe('OCCUPIED');
      expect(events.at(-1)).toMatchObject({
        reason: 'SEATED',
        status: 'OCCUPIED',
      });
      await walkIn().expect(409);

      await setStatus(id, 'COMPLETED').expect(200);
      expect(await statusNow()).toBe('FREE');
    });

    it('raniji dolazak zauzima sto odmah', async () => {
      const { id, endTime } = await reserve(14, 134);
      const response = await setStatus(id, 'SEATED').expect(200);
      const seated = response.body as { startTime: string; endTime: string };
      expect(Date.parse(seated.startTime)).toBeLessThanOrEqual(Date.now());
      expect(seated.endTime).toBe(endTime.toISOString());
      expect(await statusNow()).toBe('OCCUPIED');
    });

    it('čeka da prethodni gost ode', async () => {
      const previous = await reserve(-60, 10, ReservationStatus.WALK_IN);
      const { id } = await reserve(10, 130);
      const refused = await setStatus(id, 'SEATED').expect(409);
      expect(messageOf(refused)).toContain('Prethodni gost');
      await setStatus(previous.id, 'COMPLETED').expect(200);
      await setStatus(id, 'SEATED').expect(200);
    });

    it('nije moguć prerano, posle termina ni dva puta', async () => {
      await setStatus((await reserve(17, 137)).id, 'SEATED').expect(409);
      await setStatus((await reserve(-130, -10)).id, 'SEATED').expect(409);
      const { id } = await reserve(-9, 10);
      const results = await Promise.all([
        setStatus(id, 'SEATED'),
        setStatus(id, 'SEATED'),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    });
  });

  describe('no-show', () => {
    it('odmah oslobađa sto za walk-in', async () => {
      const { id } = await reserve(-20, 100);
      await walkIn().expect(409);
      await setStatus(id, 'NO_SHOW').expect(200);
      expect(events.at(-1)).toMatchObject({
        reason: 'NO_SHOW',
        status: 'FREE',
      });
      await walkIn().expect(201);
      await setStatus(id, 'SEATED').expect(409);
    });

    it('nije moguć pre početka ni za gosta koji sedi', async () => {
      await setStatus((await reserve(5, 60)).id, 'NO_SHOW').expect(409);
      const seated = await reserve(-20, 4, ReservationStatus.SEATED);
      await setStatus(seated.id, 'NO_SHOW').expect(409);
    });
  });

  describe('produženje', () => {
    it.each([ReservationStatus.SEATED, ReservationStatus.WALK_IN])(
      '%s se produžava i javlja klijentima',
      async (status) => {
        const { id, endTime } = await reserve(-60, 20, status);
        const response = await extend(id, 30).expect(200);
        const expected = new Date(endTime.getTime() + 30 * MINUTE);
        expect(response.body).toMatchObject({
          endTime: expected.toISOString(),
        });
        expect(events.at(-1)).toMatchObject({
          reason: 'EXTENDED',
          status: 'OCCUPIED',
          occupiedUntil: expected.toISOString(),
        });
      },
    );

    it('staje pred sledeću rezervaciju i kaže kada počinje', async () => {
      const { id } = await reserve(-60, 20, ReservationStatus.SEATED);
      const next = await reserve(50, 170);
      const refused = await extend(id, 60).expect(409);
      expect(messageOf(refused)).toMatch(/počinje u \d\d:\d\d$/);
      expect(refused.body).toMatchObject({
        conflict: { startTime: next.startTime.toISOString() },
      });
      await extend(id, 30).expect(200);
      await extend(id, 30).expect(409);
    });

    it('gost preko vremena dobija produženje od sada', async () => {
      const { id } = await reserve(-120, -10, ReservationStatus.SEATED);
      const response = await extend(id, 30).expect(200);
      const end = Date.parse((response.body as { endTime: string }).endTime);
      expect(Math.abs(end - fromNow(30).getTime())).toBeLessThan(5000);
      expect(await statusNow()).toBe('OCCUPIED');
    });

    it('odbija pogrešan status, trajanje i preko 8 sati', async () => {
      await extend((await reserve(60, 90)).id, 30).expect(409);
      await extend((await reserve(100, 120)).id, 45).expect(400);
      const long = await reserve(-440, 20, ReservationStatus.WALK_IN);
      await extend(long.id, 30).expect(409);
    });

    it('istovremeno sa rezervacijom gosta ne pravi preklapanje', async () => {
      const { id, endTime } = await reserve(-60, 20, ReservationStatus.SEATED);
      const [extension, hold] = await Promise.all([
        extend(id, 60),
        http()
          .post('/reservations/hold')
          .send({ ...place, startTime: endTime.toISOString(), guestCount: 2 }),
      ]);
      expect([
        [200, 409],
        [409, 201],
      ]).toContainEqual([extension.status, hold.status]);
    });
  });

  it('SEATED štiti sto i u samoj bazi', async () => {
    await reserve(-10, 60, ReservationStatus.SEATED);
    await expect(reserve(30, 90)).rejects.toThrow('reservation_no_overlap');
  });

  it('radi samo za osoblje tog restorana', async () => {
    const { id } = await reserve(-10, 60, ReservationStatus.SEATED);
    await http()
      .post(`/reservations/${id}/extend`)
      .send({ minutes: 30 })
      .expect(401);
    const other = await createPlace('tudji');
    const outsider = await login(other.restaurantId);
    await extend(id, 30, outsider).expect(403);
    await setStatus(id, 'COMPLETED', outsider).expect(403);
  });
});
