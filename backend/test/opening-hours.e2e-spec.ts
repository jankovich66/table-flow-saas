import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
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
import type { RestaurantAvailabilityDto } from '../src/restaurants/dto/restaurant.dto';

const MINUTE = 60_000;
/** Uvek u budućnosti, u obe polovine godine. */
const DAY = addDays(toLocal(new Date()).date, 30);
const NEXT_DAY = addDays(DAY, 1);
const at = (date: string, time: string) => toInstant({ date, time });

describe('Radno vreme (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let restaurantId: string;
  let tableId: string;
  let auth: { Authorization: string };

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

  afterAll(() => app.close());

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE "Restaurant", "User" CASCADE`;
    const restaurant = await prisma.restaurant.create({
      data: {
        name: 'Test',
        slug: 'test',
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '09:00',
        closingTime: '23:00',
        zones: { create: { name: 'Sala' } },
      },
      include: { zones: true },
    });
    restaurantId = restaurant.id;
    ({ id: tableId } = await prisma.restaurantTable.create({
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
    }));
    const staff = await prisma.user.create({
      data: {
        email: 'staff@test.rs',
        name: 'Konobar',
        passwordHash: 'ne-koristi-se',
        role: UserRole.STAFF,
        restaurantId,
      },
    });
    const token = app.get(JwtService, { strict: false }).sign({
      sub: staff.id,
    });
    auth = { Authorization: `Bearer ${token}` };
  });

  const configure = (data: {
    openingTime?: string;
    closingTime?: string;
    lastSeatingTime?: string;
    defaultReservationDurationMinutes?: number;
  }) => prisma.restaurant.update({ where: { id: restaurantId }, data });
  const http = () => request(app.getHttpServer());
  const hold = (startTime: Date, durationMinutes?: number) =>
    http().post('/reservations/hold').send({
      restaurantId,
      tableId,
      guestCount: 2,
      startTime: startTime.toISOString(),
      durationMinutes,
    });
  const walkIn = (durationMinutes: number) =>
    http()
      .post('/reservations/walk-in')
      .set(auth)
      .send({ restaurantId, tableId, guestCount: 2, durationMinutes });
  const seat = (startTime: Date, endTime: Date) =>
    prisma.reservation.create({
      data: {
        restaurantId,
        tableId,
        guestCount: 2,
        startTime,
        endTime,
        status: ReservationStatus.SEATED,
      },
    });
  const extend = (id: string, minutes: number) =>
    http().post(`/reservations/${id}/extend`).set(auth).send({ minutes });
  const messageOf = (response: { body: unknown }) =>
    (response.body as { message: string }).message;

  it('odbija termin pre otvaranja, prihvata tačno od otvaranja', async () => {
    const early = await hold(at(DAY, '08:45')).expect(400);
    expect(messageOf(early)).toBe('Restoran radi od 09:00 do 23:00');
    await hold(at(DAY, '09:00')).expect(201);
  });

  it('odbija kraj posle zatvaranja, prihvata tačno do zatvaranja', async () => {
    const late = await hold(at(DAY, '21:15')).expect(400);
    expect(messageOf(late)).toContain('zatvaranja u 23:00');
    await hold(at(DAY, '23:00')).expect(400);
    await hold(at(DAY, '23:30')).expect(400);
    expect(await prisma.reservation.count()).toBe(0);
    await hold(at(DAY, '21:00')).expect(201);
  });

  it('radi preko ponoći do 01:00', async () => {
    await configure({ openingTime: '18:00', closingTime: '01:00' });
    await hold(at(DAY, '23:15')).expect(400);
    await hold(at(NEXT_DAY, '01:00')).expect(400);
    await hold(at(NEXT_DAY, '00:30'), 45).expect(400);
    await hold(at(DAY, '17:45')).expect(400);

    const accepted = await hold(at(DAY, '22:15')).expect(201);
    expect(accepted.body).toMatchObject({
      endTime: at(NEXT_DAY, '00:15').toISOString(),
    });
    await hold(at(NEXT_DAY, '00:15'), 45).expect(201);
  });

  it('koristi trajanje i poslednji prijem restorana', async () => {
    await configure({
      defaultReservationDurationMinutes: 90,
      lastSeatingTime: '20:00',
    });
    const late = await hold(at(DAY, '20:15')).expect(400);
    expect(messageOf(late)).toBe('Poslednji prijem gostiju je u 20:00');

    const accepted = await hold(at(DAY, '20:00')).expect(201);
    expect(accepted.body).toMatchObject({
      endTime: at(DAY, '21:30').toISOString(),
    });
    const response = await http()
      .get('/restaurants/test/availability')
      .query({ dateTime: at(DAY, '20:00').toISOString() })
      .expect(200);
    const availability = response.body as RestaurantAvailabilityDto;
    expect(availability).toMatchObject({
      endTime: at(DAY, '21:30').toISOString(),
      restaurant: {
        defaultReservationDurationMinutes: 90,
        lastSeatingTime: '20:00',
      },
    });
  });

  it('produžava tačno do zatvaranja, ali ne preko', async () => {
    const { id } = await seat(at(DAY, '20:30'), at(DAY, '22:30'));
    const refused = await extend(id, 60).expect(409);
    expect(messageOf(refused)).toBe(
      'Ne može duže: restoran se zatvara u 23:00',
    );
    await extend(id, 30).expect(200);
    await extend(id, 30).expect(409);
  });

  it('produžava preko ponoći do 01:00', async () => {
    await configure({ openingTime: '18:00', closingTime: '01:00' });
    const { id } = await seat(at(DAY, '22:00'), at(DAY, '23:30'));
    const accepted = await extend(id, 60).expect(200);
    expect(accepted.body).toMatchObject({
      endTime: at(NEXT_DAY, '00:30').toISOString(),
    });
    await extend(id, 60).expect(409);
    await extend(id, 30).expect(200);
  });

  it('walk-in mora da stane do zatvaranja', async () => {
    const localTime = (minutes: number) =>
      toLocal(new Date(Date.now() + minutes * MINUTE)).time;
    await configure({
      openingTime: localTime(-60),
      closingTime: localTime(61),
    });
    await walkIn(90).expect(400);
    await walkIn(45).expect(201);

    await configure({
      openingTime: localTime(60),
      closingTime: localTime(300),
    });
    const closed = await walkIn(15).expect(400);
    expect(messageOf(closed)).toContain('Restoran radi od');
  });
});
