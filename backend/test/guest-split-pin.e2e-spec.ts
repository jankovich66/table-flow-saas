import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import {
  PaymentMethod,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import type { LoginResponseDto } from '../src/auth/dto/auth.dto';
import type { OrderDto, SplitPayResultDto } from '../src/pos/dto/pos.dto';
import type { ReportDto } from '../src/pos/dto/report.dto';
import { PrismaService } from '../src/prisma/prisma.service';
import type { ConfirmedReservationDto } from '../src/reservations/dto/reservation.dto';
import type { ManagedReservationDto } from '../src/reservations/dto/managed-reservation.dto';
import type { StaffMemberDto } from '../src/staff/dto/staff-member.dto';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';

type Auth = { Authorization: string };

const minutes = (count: number) => new Date(Date.now() + count * 60_000);
const messageOf = (response: { body: unknown }) =>
  (response.body as { message: string }).message;

describe('Link za gosta, podela računa i PIN (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let venue: Awaited<ReturnType<typeof createVenue>>;
  let other: Awaited<ReturnType<typeof createVenue>>;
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
  });

  afterEach(() => {
    socket?.disconnect();
    socket = null;
  });

  afterAll(() => app.close());

  /** Radi non-stop; stolovi imaju 4, 4 i 2 mesta. */
  async function createVenue(slug: string) {
    const { id, zones } = await prisma.restaurant.create({
      data: {
        name: slug,
        slug,
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '00:00',
        closingTime: '00:00',
        zones: { create: { name: 'Sala' } },
      },
      include: { zones: true },
    });
    const tables: string[] = [];
    for (const [index, capacity] of [4, 4, 2].entries()) {
      const table = await prisma.restaurantTable.create({
        data: {
          tableNumber: index + 1,
          capacity,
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
    const category = await prisma.menuCategory.create({
      data: { restaurantId: id, name: 'Piće', sortOrder: 0 },
    });
    const items: string[] = [];
    for (let index = 0; index < 3; index++) {
      const item = await prisma.menuItem.create({
        data: {
          restaurantId: id,
          categoryId: category.id,
          name: `Artikal ${index}`,
          priceRsd: 100 * (index + 1),
          trackStock: index === 0,
          stockQuantity: index === 0 ? 10 : null,
        },
      });
      items.push(item.id);
    }
    const login = async (role: UserRole) => {
      const user = await prisma.user.create({
        data: {
          email: `${role}-${slug}@test.rs`,
          name: `Radnik ${role}`,
          passwordHash: 'ne-koristi-se',
          role,
          restaurantId: id,
        },
      });
      const token = app
        .get(JwtService, { strict: false })
        .sign({ sub: user.id });
      return { id: user.id, auth: { Authorization: `Bearer ${token}` } };
    };
    return {
      id,
      tables,
      items,
      admin: await login(UserRole.ADMIN),
      staff: await login(UserRole.STAFF),
    };
  }

  const http = () => request(app.getHttpServer());

  /** Događaji mape u sobi prvog lokala. */
  async function listen() {
    const { port } = app.getHttpServer().address() as AddressInfo;
    socket = io(`http://127.0.0.1:${port}`, { transports: ['websocket'] });
    const events: TableStatusChangedEvent[] = [];
    socket.on('tableStatusChanged', (event: TableStatusChangedEvent) =>
      events.push(event),
    );
    await socket.emitWithAck('joinRestaurant', { restaurantId: venue.id });
    return async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return events;
    };
  }

  describe('link za gosta', () => {
    async function book(startsIn: number) {
      const held = await http()
        .post('/reservations/hold')
        .send({
          restaurantId: venue.id,
          tableId: venue.tables[0],
          startTime: minutes(startsIn).toISOString(),
          guestCount: 3,
        })
        .expect(201);
      const { id } = held.body as { id: string };
      expect(held.body).not.toHaveProperty('manageToken');
      const confirmed = await http()
        .post(`/reservations/${id}/confirm`)
        .send({ guestName: 'Ana', guestPhone: '+381601234567' })
        .expect(200);
      return confirmed.body as ConfirmedReservationDto;
    }
    const manage = (token: string) =>
      http().get(`/reservations/manage/${token}`);
    const cancel = (token: string) =>
      http().post(`/reservations/manage/${token}/cancel`);

    it('gost vidi i otkazuje rezervaciju, a mapa to odmah javlja', async () => {
      const { id, manageToken } = await book(120);
      expect(manageToken).toMatch(/^[\w-]{43}$/);
      const seen = await manage(manageToken).expect(200);
      expect(seen.headers['cache-control']).toBe('no-store');
      expect(seen.body).toMatchObject({
        restaurantName: 'prvi',
        address: 'Ulica 1',
        zoneName: 'Sala',
        tableNumber: 1,
        guestCount: 3,
        status: 'CONFIRMED',
        canCancel: true,
      });
      expect(JSON.stringify(seen.body)).not.toContain('381601234567');

      const events = await listen();
      const done = await cancel(manageToken).expect(200);
      expect(done.body as ManagedReservationDto).toMatchObject({
        status: 'CANCELLED',
        canCancel: false,
      });
      expect(
        (await events()).map(({ tableId, status, reason }) => [
          tableId,
          status,
          reason,
        ]),
      ).toEqual([[venue.tables[0], 'FREE', 'CANCELLED']]);
      expect(messageOf(await cancel(manageToken).expect(409))).toContain(
        'već otkazana',
      );
      const { status } = await prisma.reservation.findUniqueOrThrow({
        where: { id },
      });
      expect(status).toBe('CANCELLED');
    });

    it('osoblje nikad ne dobija tajni deo linka', async () => {
      const { manageToken } = await book(30);
      const date = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Belgrade',
      }).format(minutes(30));
      for (const path of ['/pos/state', `/reservations?date=${date}`]) {
        const response = await http()
          .get(path)
          .set(venue.staff.auth)
          .expect(200);
        expect(response.text).toContain('Ana');
        expect(response.text).not.toContain(manageToken);
        expect(response.text).not.toContain('manageToken');
      }
    });

    it('na manje od 60 minuta gost više ne može da otkaže', async () => {
      const { id, manageToken } = await book(59);
      const seen = await manage(manageToken).expect(200);
      expect((seen.body as ManagedReservationDto).canCancel).toBe(false);
      expect(messageOf(await cancel(manageToken).expect(409))).toContain(
        '60 minuta',
      );
      await prisma.reservation.update({
        where: { id },
        data: { startTime: minutes(61) },
      });
      await cancel(manageToken).expect(200);
    });

    it('ne prihvata nepostojeći link ni ID rezervacije', async () => {
      const { id } = await book(120);
      for (const token of [id, 'x'.repeat(43), 'kratak']) {
        await manage(token).expect(404);
      }
      await cancel('x'.repeat(43)).expect(404);
    });

    it('istovremeno premeštanje i otkazivanje ostavljaju jedan ishod', async () => {
      const { id, manageToken } = await book(120);
      const [cancelled, moved] = await Promise.all([
        cancel(manageToken),
        http()
          .patch(`/reservations/${id}/reassign-table`)
          .set(venue.staff.auth)
          .send({ tableId: venue.tables[1] }),
      ]);
      const { status } = await prisma.reservation.findUniqueOrThrow({
        where: { id },
      });
      expect(status).toBe(cancelled.status === 200 ? 'CANCELLED' : 'CONFIRMED');
      expect([cancelled.status, moved.status]).toContain(200);
    });

    it('ograničava broj pokušaja', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++) {
        statuses.push((await cancel('y'.repeat(43))).status);
      }
      expect(statuses.at(-1)).toBe(429);
    });
  });

  /** Račun na prvom stolu: 4 komada od 100 i 2 komada od 200 dinara. */
  async function openBill() {
    const opened = await http()
      .post(`/pos/tables/${venue.tables[0]}/open-order`)
      .set(venue.staff.auth)
      .send({})
      .expect(201);
    const { id } = opened.body as OrderDto;
    let order = opened.body as OrderDto;
    for (const [index, quantity] of [4, 2].entries()) {
      const added = await http()
        .post(`/pos/orders/${id}/items`)
        .set(venue.staff.auth)
        .send({ menuItemId: venue.items[index], quantity })
        .expect(201);
      order = added.body as OrderDto;
    }
    return order;
  }

  describe('podela računa', () => {
    const split = (
      { id, totalRsd }: OrderDto,
      items: [string, number][],
      data: Record<string, unknown> = {},
      auth: Auth = venue.admin.auth,
    ) =>
      http()
        .post(`/pos/orders/${id}/split-pay`)
        .set(auth)
        .send({
          items: items.map(([orderItemId, quantity]) => ({
            orderItemId,
            quantity,
          })),
          paymentMethod: PaymentMethod.CARD,
          expectedOrderTotalRsd: totalRsd,
          ...data,
        });
    const guest = ({ reservationId }: OrderDto) =>
      prisma.reservation.findUniqueOrThrow({ where: { id: reservationId! } });
    const stock = async () =>
      (
        await prisma.menuItem.findUniqueOrThrow({
          where: { id: venue.items[0] },
        })
      ).stockQuantity;

    it('naplaćuje deo, pa ostatak, a sto oslobađa tek na kraju', async () => {
      const order = await openBill();
      const [coffee, juice] = order.items;
      const events = await listen();
      const first = await split(
        order,
        [
          [coffee.id, 1],
          [juice.id, 2],
        ],
        { discountPercent: 10 },
      ).expect(200);
      const { paid, remaining } = first.body as SplitPayResultDto;
      expect(paid).toMatchObject({
        status: 'PAID',
        totalRsd: 450,
        paymentMethod: 'CARD',
        closedBy: 'Radnik ADMIN',
        openedBy: 'Radnik STAFF',
      });
      expect(paid.items.map(({ quantity }) => quantity).sort()).toEqual([1, 2]);
      expect(remaining).toMatchObject({
        id: order.id,
        status: 'OPEN',
        totalRsd: 300,
      });
      expect(remaining!.items).toHaveLength(1);
      expect((await guest(order)).status).toBe('WALK_IN');
      expect(await events()).toEqual([]);
      expect(await stock()).toBe(6);

      const last = await split(remaining!, [[coffee.id, 3]], {
        paymentMethod: PaymentMethod.CASH,
      }).expect(200);
      expect(last.body).toMatchObject({
        paid: { id: order.id, status: 'PAID', totalRsd: 300 },
        remaining: null,
      });
      expect((await guest(order)).status).toBe('COMPLETED');
      expect((await events()).map(({ status }) => status)).toEqual(['FREE']);
      expect(await stock()).toBe(6);

      const response = await http()
        .get('/pos/reports')
        .set(venue.admin.auth)
        .expect(200);
      const report = response.body as ReportDto;
      expect(report.totals).toEqual({
        revenueRsd: 750,
        paidOrders: 2,
        averageRsd: 375,
        discountRsd: 50,
      });
      expect(report.payments).toEqual({ CASH: 300, CARD: 450, OTHER: 0 });
      expect(
        report.staff.map(({ name, openedOrders }) => [name, openedOrders]),
      ).toEqual([
        ['Radnik ADMIN', 0],
        ['Radnik STAFF', 1],
      ]);
    });

    it('ponovljen i istovremen zahtev ne naplaćuju isti deo dvaput', async () => {
      const order = await openBill();
      const responses = await Promise.all(
        [1, 2, 3].map(() => split(order, [[order.items[0].id, 1]])),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([
        200, 409, 409,
      ]);
      expect(await prisma.tableOrder.count()).toBe(2);
    });

    it('poništen ostatak vraća samo svoje zalihe i završava posetu', async () => {
      const order = await openBill();
      await split(order, [[order.items[0].id, 3]]).expect(200);
      await http()
        .post(`/pos/orders/${order.id}/cancel`)
        .set(venue.admin.auth)
        .expect(200);
      expect(await stock()).toBe(7);
      expect((await guest(order)).status).toBe('COMPLETED');
    });

    it('odbija prevelike količine, duplikate, prazan izbor i tuđ račun', async () => {
      const order = await openBill();
      const [{ id }] = order.items;
      await split(order, [[id, 5]]).expect(409);
      await split(order, [[order.id, 1]]).expect(409);
      await split(order, []).expect(400);
      await split(order, [[id, 0]]).expect(400);
      await split(order, [
        [id, 1],
        [id, 1],
      ]).expect(400);
      await split(order, [[id, 1]], { paymentMethod: 'CEK' }).expect(400);
      await split(order, [[id, 1]], {}, other.admin.auth).expect(404);
      expect(await prisma.tableOrder.count()).toBe(1);
    });
  });

  describe('PIN za kasu', () => {
    const setPin = (
      id: string,
      pin: string | null,
      auth: Auth = venue.admin.auth,
    ) =>
      http().patch(`/restaurants/my/staff/${id}/pin`).set(auth).send({ pin });
    const enter = (pin: string, auth: Auth = venue.staff.auth) =>
      http().post('/pos/operator').set(auth).send({ pin });
    const authOf = (response: { body: unknown }): Auth => ({
      Authorization: `Bearer ${(response.body as LoginResponseDto).accessToken}`,
    });

    it('postavlja ga samo administrator, i jedinstven je u lokalu', async () => {
      const set = await setPin(venue.staff.id, '0042').expect(200);
      expect((set.body as StaffMemberDto).hasPin).toBe(true);
      expect(set.text).not.toContain('posPinHash');
      expect(messageOf(await setPin(venue.admin.id, '0042').expect(409))).toBe(
        'Ovaj PIN već koristi drugi radnik',
      );
      await setPin(venue.admin.id, '1111').expect(200);
      await setPin(other.staff.id, '0042', other.admin.auth).expect(200);
      await setPin(venue.staff.id, '2222', venue.staff.auth).expect(403);
      await setPin(other.staff.id, '3333').expect(404);
      for (const pin of ['123', '12345', '12a4', '']) {
        await setPin(venue.staff.id, pin).expect(400);
      }
      const { posPinHash } = await prisma.user.findUniqueOrThrow({
        where: { id: venue.staff.id },
        select: { posPinHash: true },
      });
      expect(posPinHash).not.toContain('0042');
    });

    it('ne menja PIN drugom administratoru', async () => {
      const { id } = await prisma.user.create({
        data: {
          email: 'drugi-vlasnik@test.rs',
          name: 'Drugi',
          passwordHash: 'x',
          role: UserRole.ADMIN,
          restaurantId: venue.id,
        },
      });
      await setPin(id, '4444').expect(404);
    });

    it('prebacuje radnika, a vlasniku ne otvara administraciju', async () => {
      await setPin(venue.admin.id, '1111').expect(200);
      const order = await openBill();
      const switched = await enter('1111').expect(200);
      expect((switched.body as LoginResponseDto).user).toMatchObject({
        id: venue.admin.id,
        role: 'ADMIN',
        posOnly: true,
      });
      const auth = authOf(switched);
      const me = await http().get('/auth/me').set(auth).expect(200);
      expect(me.body).toEqual((switched.body as LoginResponseDto).user);
      for (const path of ['/pos/reports', '/restaurants/my/staff']) {
        await http().get(path).set(auth).expect(403);
      }
      await setPin(venue.staff.id, '2222', auth).expect(403);
      // Poništavanje računa sa stavkama ostaje vlasniku i na kasi.
      await http().post(`/pos/orders/${order.id}/cancel`).set(auth).expect(200);
      const { closedByUserId } = await prisma.tableOrder.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(closedByUserId).toBe(venue.admin.id);
    });

    it('uklonjen PIN i deaktivacija odmah prekidaju pristup', async () => {
      await setPin(venue.staff.id, '2222').expect(200);
      const auth = authOf(await enter('2222', venue.admin.auth).expect(200));
      await setPin(venue.staff.id, null).expect(200);
      await http().get('/pos/state').set(auth).expect(401);
      await enter('2222', venue.admin.auth).expect(403);

      await setPin(venue.staff.id, '2222').expect(200);
      const active = (value: boolean) =>
        http()
          .patch(`/restaurants/my/staff/${venue.staff.id}`)
          .set(venue.admin.auth)
          .send({ active: value })
          .expect(200);
      await active(false);
      await setPin(venue.admin.id, '2222').expect(200);
      expect(((await active(true)).body as StaffMemberDto).hasPin).toBe(false);
    });

    it('tuđ PIN ne važi, a posle pet grešaka čeka i tačan', async () => {
      await setPin(other.staff.id, '9999', other.admin.auth).expect(200);
      await setPin(venue.staff.id, '2222').expect(200);
      await http().post('/pos/operator').send({ pin: '2222' }).expect(401);
      const wrong = await Promise.all(
        Array.from({ length: 7 }, () => enter('9999')),
      );
      expect(wrong.map(({ status }) => status).sort()).toEqual([
        403, 403, 403, 403, 403, 429, 429,
      ]);
      await enter('2222').expect(429);
      await enter('9999', other.admin.auth).expect(200);
    });
  });
});
