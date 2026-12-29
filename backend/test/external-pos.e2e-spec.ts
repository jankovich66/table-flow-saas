import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { StaffUserDto } from '../src/auth/dto/auth.dto';
import {
  PosMode,
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import type {
  PosKeyDto,
  PosSyncDto,
  PosSyncResultDto,
} from '../src/pos-integration/dto/pos-integration.dto';
import { PosSilenceService } from '../src/pos-integration/pos-silence.service';
import { PrismaService } from '../src/prisma/prisma.service';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';
import { NoShowService } from '../src/reservations/no-show.service';
import type { RestaurantAvailabilityDto } from '../src/restaurants/dto/restaurant.dto';
import type { VenueSettingsDto } from '../src/restaurants/dto/venue-settings.dto';

type Auth = { Authorization: string };

const minutes = (count: number) => new Date(Date.now() + count * 60_000);
const messageOf = (response: { body: unknown }) =>
  String((response.body as { message: string | string[] }).message);

describe('Postojeća kasa lokala (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let venue: Awaited<ReturnType<typeof createVenue>>;
  let other: Awaited<ReturnType<typeof createVenue>>;
  let session: string;
  let sequence: number;
  let socket: Socket | null = null;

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
    session = randomUUID();
    sequence = 0;
  });

  afterEach(() => {
    socket?.disconnect();
    socket = null;
  });

  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  /** Radi non-stop, koristi svoju kasu i ima stolove 1, 2 i 3 za po 4 gosta. */
  async function createVenue(slug: string) {
    const { id, zones } = await prisma.restaurant.create({
      data: {
        name: slug,
        slug,
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '00:00',
        closingTime: '00:00',
        posMode: PosMode.EXTERNAL,
        zones: { create: { name: 'Sala' } },
      },
      include: { zones: true },
    });
    const tables: string[] = [];
    for (let index = 0; index < 3; index++) {
      const table = await prisma.restaurantTable.create({
        data: {
          tableNumber: index + 1,
          capacity: 4,
          shape: TableShape.ROUND,
          x: 50 + index * 150,
          y: 50,
          width: 90,
          height: 90,
          zoneId: zones[0].id,
          restaurantId: id,
        },
      });
      tables.push(table.id);
    }
    const login = async (role: UserRole): Promise<Auth> => {
      const user = await prisma.user.create({
        data: {
          email: `${role}-${slug}@test.rs`,
          name: role,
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
    const admin = await login(UserRole.ADMIN);
    const staff = await login(UserRole.STAFF);
    const response = await request(app.getHttpServer())
      .post('/restaurants/my/external-pos-key')
      .set(admin)
      .expect(201);
    const { key } = response.body as PosKeyDto;
    return {
      id,
      slug,
      zoneId: zones[0].id,
      tables,
      admin,
      staff,
      till: { Authorization: `Bearer ${key}` },
    };
  }

  const post = (body: object, till: Auth = venue.till) =>
    http().post('/pos-integration/sync').set(till).send(body);

  const list = (tableNumbers: number[]): PosSyncDto => ({
    session,
    sequence: ++sequence,
    sentAt: new Date().toISOString(),
    openTables: tableNumbers.map((tableNumber) => ({ tableNumber })),
  });

  async function sync(...tableNumbers: number[]): Promise<PosSyncResultDto> {
    const response = await post(list(tableNumbers)).expect(200);
    const body: unknown = response.body;
    return body as PosSyncResultDto;
  }

  async function floor(at = new Date()): Promise<RestaurantAvailabilityDto> {
    const response = await http()
      .get(`/restaurants/${venue.slug}/availability`)
      .query({ dateTime: at.toISOString(), durationMinutes: 15 })
      .expect(200);
    const body: unknown = response.body;
    return body as RestaurantAvailabilityDto;
  }

  const statuses = async (at?: Date) =>
    (await floor(at)).tables.map((t) => t.status);

  const reserve = (
    table: number,
    start: number,
    end: number,
    status: ReservationStatus = ReservationStatus.CONFIRMED,
  ) =>
    prisma.reservation.create({
      data: {
        restaurantId: venue.id,
        tableId: venue.tables[table - 1],
        startTime: minutes(start),
        endTime: minutes(end),
        guestCount: 2,
        guestName: 'Mila',
        guestPhone: '+38160111222',
        status,
        ...(status === ReservationStatus.HELD
          ? { expiresAt: minutes(5) }
          : { code: `49${50 + table}` }),
      },
    });

  const statusOf = async (id: string) =>
    (await prisma.reservation.findUniqueOrThrow({ where: { id } })).status;

  const setStatus = (id: string, status: ReservationStatus) =>
    http()
      .patch(`/reservations/${id}/status`)
      .set(venue.staff)
      .send({ status });

  const settings = (body: object, auth: Auth = venue.admin) =>
    http().patch('/restaurants/my').set(auth).send(body);

  const silence = (count: number) =>
    prisma.restaurant.update({
      where: { id: venue.id },
      data: { externalPosLastSyncAt: minutes(-count) },
    });

  async function listen() {
    const { port } = app.getHttpServer().address() as AddressInfo;
    socket = io(`http://127.0.0.1:${port}`, { transports: ['websocket'] });
    const events: TableStatusChangedEvent[] = [];
    let updates = 0;
    socket.on('tableStatusChanged', (event: TableStatusChangedEvent) =>
      events.push(event),
    );
    socket.on('restaurantUpdated', () => updates++);
    await socket.emitWithAck('joinRestaurant', { restaurantId: venue.id });
    return {
      events,
      updates: () => updates,
      settle: () => new Promise((resolve) => setTimeout(resolve, 100)),
    };
  }

  describe('ključ', () => {
    it('odbija zahtev bez ključa, sa pogrešnim i sa prijavom radnika', async () => {
      await http().post('/pos-integration/sync').send(list([])).expect(401);
      const wrong = { Authorization: `Bearer tfk_${'x'.repeat(43)}` };
      await post(list([]), wrong).expect(401);
      await post(list([]), venue.admin).expect(401);
    });

    it('ključ jednog lokala ne menja drugi', async () => {
      await sync(1);
      await post(list([2]), other.till).expect(200);
      expect(await statuses()).toEqual(['OCCUPIED', 'FREE', 'FREE']);
    });

    it('čuva samo hash, a nov ključ odmah gasi stari', async () => {
      const { externalPosKeyHash } = await prisma.restaurant.findUniqueOrThrow({
        where: { id: venue.id },
        omit: { externalPosKeyHash: false },
      });
      expect(venue.till.Authorization).not.toContain(externalPosKeyHash);
      const response = await http()
        .post('/restaurants/my/external-pos-key')
        .set(venue.admin)
        .expect(201);
      const body: unknown = response.body;
      await post(list([])).expect(401);
      await post(list([]), {
        Authorization: `Bearer ${(body as PosKeyDto).key}`,
      }).expect(200);
    });

    it('poništen ključ oslobađa stolove', async () => {
      await sync(1, 2);
      await http()
        .delete('/restaurants/my/external-pos-key')
        .set(venue.admin)
        .expect(204);
      await post(list([1])).expect(401);
      expect(await statuses()).toEqual(['FREE', 'FREE', 'FREE']);
      const response = await http()
        .get('/restaurants/my')
        .set(venue.admin)
        .expect(200);
      const body: unknown = response.body;
      expect(body as VenueSettingsDto).toMatchObject({
        externalPosKeyActive: false,
        externalPosLastSyncAt: null,
      });
      expect(JSON.stringify(body)).not.toContain('Hash');
    });

    it('konobar ne može da pravi ni da poništi ključ', async () => {
      const path = '/restaurants/my/external-pos-key';
      await http().post(path).set(venue.staff).expect(403);
      await http().delete(path).set(venue.staff).expect(403);
      await http().post(path).expect(401);
    });

    it('više od 60 poziva u minutu se odbija samo tom lokalu', async () => {
      const codes: number[] = [];
      for (let index = 0; index < 61; index++) {
        codes.push((await post({}, venue.till)).status);
      }
      expect(codes.slice(0, 60).every((code) => code === 400)).toBe(true);
      expect(codes[60]).toBe(429);
      await post(list([]), other.till).expect(200);
    });
  });

  describe('spisak stolova', () => {
    it('otvara i zatvara stolove i javlja promenu sobi lokala', async () => {
      const room = await listen();
      const { applied, tables, restaurantName } = await sync(1, 3);
      expect(applied).toBe(true);
      expect(restaurantName).toBe('prvi');
      expect(tables.map((t) => t.status)).toEqual([
        'OCCUPIED',
        'FREE',
        'OCCUPIED',
      ]);
      await sync(3);
      expect(await statuses()).toEqual(['FREE', 'FREE', 'OCCUPIED']);
      await room.settle();
      expect(
        room.events
          .filter((e) => e.tableId === venue.tables[0])
          .map((e) => [e.reason, e.status]),
      ).toEqual([
        ['POS_OPENED', 'OCCUPIED'],
        ['POS_CLOSED', 'FREE'],
      ]);
      expect(room.events).toHaveLength(3);
    });

    it('isto stanje ne šalje nove događaje', async () => {
      await sync(1);
      const room = await listen();
      await sync(1);
      await room.settle();
      expect(room.events).toEqual([]);
      expect(room.updates()).toBe(0);
    });

    it('ponovljen i zakasneo spisak se odbacuje, a novo pokretanje važi', async () => {
      const old = list([]);
      await sync(1);
      const response = await post(old).expect(200);
      const body: unknown = response.body;
      expect((body as PosSyncResultDto).applied).toBe(false);
      expect((await statuses())[0]).toBe('OCCUPIED');
      session = randomUUID();
      sequence = 0;
      await sync();
      expect((await statuses())[0]).toBe('FREE');
    });

    it('bez spiska se ništa ne menja, ni vreme javljanja', async () => {
      await sync(1);
      await silence(10);
      const { openTables, ...rest } = list([]);
      expect(openTables).toEqual([]);
      const response = await post(rest).expect(200);
      const body: unknown = response.body;
      expect((body as PosSyncResultDto).applied).toBe(false);
      const { tables, posDelayed } = await floor();
      expect(tables[0].status).toBe('OCCUPIED');
      expect(posDelayed).toBe(true);
    });

    it('nepoznat sto se prijavljuje, a dupli se računa jednom', async () => {
      const { unknownTables } = await sync(2, 2, 77);
      expect(unknownTables).toEqual([77]);
      expect(await statuses()).toEqual(['FREE', 'OCCUPIED', 'FREE']);
    });

    it('odbija artikle, iznose i neispravne podatke', async () => {
      const valid = list([1]);
      const bad = [
        { ...valid, total: 1200 },
        { ...valid, openTables: [{ tableNumber: 1, items: ['Kafa'] }] },
        { ...valid, openTables: [{ tableNumber: '1' }] },
        { ...valid, openTables: null },
        { ...valid, session: 'x' },
        { ...valid, sequence: 0 },
      ];
      for (const body of bad) await post(body).expect(400);
      expect((await statuses())[0]).toBe('FREE');
    });

    it('ne šalje kasi podatke o gostima', async () => {
      await reserve(1, 30, 120);
      const result = await sync();
      expect(result.tables[0].reservedAt).not.toBeNull();
      expect(result.tables[1].reservedAt).toBeNull();
      expect(JSON.stringify(result)).not.toMatch(/Mila|38160|4951/);
    });

    it('istovremeni spiskovi istog lokala ne kvare stanje', async () => {
      const bodies = [[1], [1, 2], [2, 3], [3]].map(list);
      const responses = await Promise.all(bodies.map((body) => post(body)));
      expect(responses.every((r) => r.status === 200)).toBe(true);
      expect(await statuses()).toEqual(['FREE', 'FREE', 'OCCUPIED']);
    });
  });

  describe('rezervacije', () => {
    it('potvrđena rezervacija ostaje, a sto se ne nudi za sada', async () => {
      const { id } = await reserve(1, 180, 300);
      await sync(1);
      expect(await statusOf(id)).toBe('CONFIRMED');
      expect((await statuses(minutes(185)))[0]).toBe('RESERVED');
      const hold = (startTime: Date) =>
        http().post('/reservations/hold').send({
          restaurantId: venue.id,
          tableId: venue.tables[0],
          startTime: startTime.toISOString(),
          guestCount: 2,
        });
      await hold(minutes(5)).expect(409);
      await hold(minutes(600)).expect(201);
    });

    it('prekida biranje stola za odmah, ali ne i za kasnije', async () => {
      const now = await reserve(1, 5, 60, ReservationStatus.HELD);
      const later = await reserve(2, 60, 120, ReservationStatus.HELD);
      await sync(1, 2);
      expect(await statusOf(now.id)).toBe('CANCELLED');
      expect(await statusOf(later.id)).toBe('HELD');
    });

    it('istovremena rezervacija i otvaranje stola ne ostavljaju oba', async () => {
      const [hold] = await Promise.all([
        http()
          .post('/reservations/hold')
          .send({
            restaurantId: venue.id,
            tableId: venue.tables[0],
            startTime: minutes(1).toISOString(),
            guestCount: 2,
          }),
        sync(1),
      ]);
      expect([201, 409]).toContain(hold.status);
      const held = await prisma.reservation.count({
        where: { status: ReservationStatus.HELD },
      });
      expect(held).toBe(0);
      expect((await statuses())[0]).toBe('OCCUPIED');
    });

    it('otvoren sto zadržava rok za dolazak, a zatvaranje ga pokreće ispočetka', async () => {
      const { id } = await reserve(1, -20, 90);
      await sync(1);
      const noShow = app.get(NoShowService);
      await noShow.releaseOverdue();
      expect(await statusOf(id)).toBe('CONFIRMED');
      await sync();
      await noShow.releaseOverdue();
      const saved = await prisma.reservation.findUniqueOrThrow({
        where: { id },
      });
      expect(saved.status).toBe('CONFIRMED');
      expect(saved.arrivalDeadline!.getTime()).toBeGreaterThan(
        minutes(14).getTime(),
      );
    });

    it('zatvoren račun završava boravak gosta koji je sedeo', async () => {
      const { id } = await reserve(1, -30, 60);
      await setStatus(id, ReservationStatus.SEATED).expect(200);
      await sync(1);
      await sync();
      expect(await statusOf(id)).toBe('COMPLETED');
      expect((await statuses())[0]).toBe('FREE');
    });

    it('konobar sme prvo da otvori račun, pa da upiše dolazak', async () => {
      const { id } = await reserve(1, 5, 90);
      await sync(1);
      await setStatus(id, ReservationStatus.SEATED).expect(200);
    });

    it('dok sede prethodni gosti, dolazak se odbija', async () => {
      const { id } = await reserve(1, 5, 90);
      const body = list([]);
      await post({
        ...body,
        openTables: [
          { tableNumber: 1, openedAt: minutes(-60).toISOString() },
          { tableNumber: 1, openedAt: minutes(-2).toISOString() },
        ],
      }).expect(200);
      const refused = await setStatus(id, ReservationStatus.SEATED).expect(409);
      expect(messageOf(refused)).toContain('Prethodni gost');
    });

    it('pogrešan sat računara ne menja kada je sto otvoren', async () => {
      const { id } = await reserve(1, 5, 90);
      await post({
        ...list([]),
        sentAt: minutes(-600).toISOString(),
        openTables: [{ tableNumber: 1, openedAt: minutes(-603).toISOString() }],
      }).expect(200);
      await setStatus(id, ReservationStatus.SEATED).expect(200);
    });

    it('konobar ne oslobađa sto koji kasa drži, osim kada ona ćuti', async () => {
      const { id } = await reserve(1, -10, 60);
      await setStatus(id, ReservationStatus.SEATED).expect(200);
      await sync(1);
      const refused = await setStatus(id, ReservationStatus.COMPLETED);
      expect(refused.status).toBe(409);
      expect(messageOf(refused)).toContain('kasi lokala');
      await silence(5);
      await setStatus(id, ReservationStatus.COMPLETED).expect(200);
      expect((await statuses())[0]).toBe('FREE');
    });
  });

  describe('kasa koja ćuti', () => {
    it('posle 3 minuta gosti vide oznaku, a javljanje je sklanja', async () => {
      expect((await floor()).posDelayed).toBe(true);
      await sync(1);
      expect((await floor()).posDelayed).toBe(false);
      const room = await listen();
      await silence(3.2);
      await app.get(PosSilenceService).announceSilent();
      await room.settle();
      expect(room.updates()).toBe(1);
      expect((await floor()).posDelayed).toBe(true);
      await sync(1);
      await room.settle();
      expect(room.updates()).toBe(2);
      expect((await floor()).posDelayed).toBe(false);
    });

    it('stolovi se oslobađaju tek posle još jednog uobičajenog boravka', async () => {
      await sync(1);
      const service = app.get(PosSilenceService);
      await silence(119);
      await service.releaseForgotten();
      expect((await statuses())[0]).toBe('OCCUPIED');
      await silence(121);
      const room = await listen();
      await service.releaseForgotten();
      await room.settle();
      expect((await statuses())[0]).toBe('FREE');
      expect(room.events.map((e) => e.status)).toEqual(['FREE']);
    });
  });

  describe('režim kase', () => {
    const openOrder = () =>
      http()
        .post(`/pos/tables/${venue.tables[0]}/open-order`)
        .set(venue.staff)
        .send({ guestCount: 2 });

    it('u režimu EXTERNAL ugrađena kasa ne radi', async () => {
      expect(messageOf(await openOrder().expect(409))).toContain('svoju kasu');
      await http().get('/pos/state').set(venue.staff).expect(409);
      const response = await http()
        .get('/auth/me')
        .set(venue.staff)
        .expect(200);
      const body: unknown = response.body;
      expect((body as StaffUserDto).restaurant.posMode).toBe('EXTERNAL');
    });

    it('povratak na ugrađenu kasu oslobađa stolove i odbija spoljnu', async () => {
      await sync(1);
      await settings({ posMode: 'BUILT_IN' }).expect(200);
      const { tables, posDelayed } = await floor();
      expect(tables[0].status).toBe('FREE');
      expect(posDelayed).toBe(false);
      await post(list([1])).expect(409);
      await openOrder().expect(201);
      const refused = await settings({ posMode: 'EXTERNAL' }).expect(409);
      expect(messageOf(refused)).toContain('otvorenih računa (1)');
    });

    it('istovremeno otvaranje računa i prelazak ne ostavljaju račun', async () => {
      await settings({ posMode: 'BUILT_IN' }).expect(200);
      const [order, change] = await Promise.all([
        openOrder(),
        settings({ posMode: 'EXTERNAL' }),
      ]);
      expect([order.status, change.status].sort()).not.toEqual([200, 201]);
    });

    it('menja ga samo administrator, i samo ispravnom vrednošću', async () => {
      await settings({ posMode: 'BUILT_IN' }, venue.staff).expect(403);
      await settings({ posMode: 'DRUGO' }).expect(400);
      await settings({ posMode: null }).expect(400);
    });

    it('javni podaci ne otkrivaju kasu lokala', async () => {
      const { restaurant } = await floor();
      expect(Object.keys(restaurant).join()).not.toMatch(/pos/i);
    });

    it('sto otvoren u kasi ne može da se obriše', async () => {
      await sync(1);
      const refused = await http()
        .put(`/restaurants/my/zones/${venue.zoneId}/layout`)
        .set(venue.admin)
        .send({
          version: 1,
          tables: [],
          deletedIds: venue.tables,
          fixtures: [],
        });
      expect([refused.status, messageOf(refused)]).toEqual([
        409,
        expect.stringContaining('kasi lokala') as string,
      ]);
    });
  });
});
