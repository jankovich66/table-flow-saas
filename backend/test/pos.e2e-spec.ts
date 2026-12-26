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
  OrderStatus,
  PaymentMethod,
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import type { OrderDto, PosStateDto } from '../src/pos/dto/pos.dto';
import { PrismaService } from '../src/prisma/prisma.service';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';
import type { RestaurantAvailabilityDto } from '../src/restaurants/dto/restaurant.dto';

type Auth = { Authorization: string };

interface Venue {
  id: string;
  slug: string;
  zoneId: string;
  /** Tri stola: 4, 4 i 2 mesta. */
  tables: string[];
  coffee: string;
  /** Prate se zalihe, na stanju je 3. */
  beer: string;
  adminId: string;
  staffId: string;
  admin: Auth;
  staff: Auth;
}

const minutes = (count: number) => new Date(Date.now() + count * 60_000);

describe('POS kasa (e2e)', () => {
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

  /** Radi non-stop, da testovi prolaze u svako doba. */
  async function createVenue(slug: string): Promise<Venue> {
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
    const item = (data: {
      name: string;
      priceRsd: number;
      trackStock?: boolean;
      stockQuantity?: number;
    }) =>
      prisma.menuItem.create({
        data: { ...data, restaurantId: id, categoryId: category.id },
      });
    const coffee = await item({ name: 'Espreso', priceRsd: 180 });
    const beer = await item({
      name: 'Pivo',
      priceRsd: 300,
      trackStock: true,
      stockQuantity: 3,
    });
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
    const [admin, staff] = [
      await login(UserRole.ADMIN),
      await login(UserRole.STAFF),
    ];
    return {
      id,
      slug,
      zoneId: zones[0].id,
      tables,
      coffee: coffee.id,
      beer: beer.id,
      adminId: admin.id,
      staffId: staff.id,
      admin: admin.auth,
      staff: staff.auth,
    };
  }

  const http = () => request(app.getHttpServer());
  type Method = 'post' | 'patch' | 'delete';
  const send = (
    method: Method,
    path: string,
    body: object = {},
    auth: Auth = venue.staff,
  ) => http()[method](`/pos/${path}`).set(auth).send(body);

  async function ok(
    method: Method,
    path: string,
    body: object = {},
    auth?: Auth,
  ): Promise<OrderDto> {
    const response = await send(method, path, body, auth);
    if (response.status >= 300) {
      throw new Error(`${path}: ${JSON.stringify(response.body)}`);
    }
    return response.body as OrderDto;
  }

  const open = (index = 0, body: object = {}) =>
    ok('post', `tables/${venue.tables[index]}/open-order`, body);
  const add = (orderId: string, menuItemId: string, extra: object = {}) =>
    ok('post', `orders/${orderId}/items`, { menuItemId, ...extra });
  const pay = (orderId: string, extra: object = {}) =>
    send('post', `orders/${orderId}/close`, {
      paymentMethod: PaymentMethod.CASH,
      ...extra,
    });
  const messageOf = (response: { body: unknown }) =>
    (response.body as { message: string }).message;
  const stock = async () =>
    (await prisma.menuItem.findUniqueOrThrow({ where: { id: venue.beer } }))
      .stockQuantity;
  const reservationOf = (order: OrderDto) =>
    prisma.reservation.findUniqueOrThrow({
      where: { id: order.reservationId! },
    });

  async function state(auth = venue.staff): Promise<PosStateDto> {
    const response = await http().get('/pos/state').set(auth).expect(200);
    return response.body as PosStateDto;
  }

  /** Ono što vide gosti na javnoj stranici. */
  async function publicStatus(index = 0): Promise<string> {
    const response = await http()
      .get(`/restaurants/${venue.slug}/availability`)
      .query({ dateTime: new Date().toISOString(), durationMinutes: 15 })
      .expect(200);
    return (response.body as RestaurantAvailabilityDto).tables[index].status;
  }

  function reserve(
    index: number,
    from: number,
    to: number,
    status: ReservationStatus = ReservationStatus.CONFIRMED,
    guestCount = 2,
  ) {
    return prisma.reservation.create({
      data: {
        restaurantId: venue.id,
        tableId: venue.tables[index],
        startTime: minutes(from),
        endTime: minutes(to),
        guestCount,
        guestName: 'Ana',
        status,
        expiresAt: status === ReservationStatus.HELD ? minutes(5) : null,
      },
    });
  }

  /** Gost je ostao duže od predviđenog. */
  const overstay = (order: OrderDto) =>
    prisma.reservation.update({
      where: { id: order.reservationId! },
      data: { startTime: minutes(-180), endTime: minutes(-60) },
    });

  describe('pristup', () => {
    it('traži prijavu, a radi i za konobara i za administratora', async () => {
      await http().get('/pos/state').expect(401);
      await http()
        .post(`/pos/tables/${venue.tables[0]}/open-order`)
        .expect(401);
      const order = await open();
      await ok(
        'post',
        `orders/${order.id}/items`,
        { menuItemId: venue.coffee },
        venue.admin,
      );
    });

    it('tuđ lokal ne vidi i ne menja račune', async () => {
      const order = await add((await open()).id, venue.coffee);
      const itemId = order.items[0].id;
      const attempts: [Method, string, object?][] = [
        ['post', `tables/${venue.tables[1]}/open-order`],
        ['post', `orders/${order.id}/items`, { menuItemId: other.coffee }],
        ['patch', `orders/${order.id}/items/${itemId}`, { quantity: 9 }],
        ['delete', `orders/${order.id}/items/${itemId}`],
        ['post', `orders/${order.id}/transfer`, { tableId: other.tables[0] }],
        ['post', `orders/${order.id}/close`, { paymentMethod: 'CASH' }],
        ['post', `orders/${order.id}/cancel`],
      ];
      for (const [method, path, body] of attempts) {
        await send(method, path, body, other.admin).expect(404);
      }
      expect((await state(other.staff)).orders).toEqual([]);
      expect((await state()).orders).toEqual([order]);

      // Ni svoj račun ne prima tuđ artikal, ni tuđ sto.
      await send('post', `orders/${order.id}/items`, {
        menuItemId: other.coffee,
      }).expect(404);
      await send('post', `orders/${order.id}/transfer`, {
        tableId: other.tables[0],
      }).expect(404);
    });
  });

  describe('otvaranje računa', () => {
    it('zauzima slobodan sto i za goste', async () => {
      expect(await publicStatus()).toBe('FREE');
      const order = await open(0, { note: ' Rođendan ' });
      expect(order).toMatchObject({
        tableNumber: 1,
        status: 'OPEN',
        totalRsd: 0,
        note: 'Rođendan',
        openedBy: 'Radnik STAFF',
        items: [],
      });
      expect(await reservationOf(order)).toMatchObject({
        status: 'WALK_IN',
        guestCount: 1,
      });
      expect(await publicStatus()).toBe('OCCUPIED');
    });

    it('vezuje se za gosta koji već sedi', async () => {
      const guest = await reserve(0, -30, 60, ReservationStatus.SEATED);
      const order = await open();
      expect(order.reservationId).toBe(guest.id);
      expect(await prisma.reservation.count()).toBe(1);
    });

    it('skraćuje boravak do naredne rezervacije', async () => {
      const next = await reserve(0, 40, 100);
      const { endTime } = await reservationOf(
        await open(0, { acknowledgedReservationId: next.id }),
      );
      expect(endTime).toEqual(next.startTime);

      await reserve(1, 10, 100);
      const refused = await send(
        'post',
        `tables/${venue.tables[1]}/open-order`,
      ).expect(409);
      expect(messageOf(refused)).toContain('počinje u');
    });

    it('ne preuzima rezervisan ni zaključan sto', async () => {
      await reserve(0, -5, 60);
      await reserve(1, -5, 60, ReservationStatus.HELD);
      const reserved = await send(
        'post',
        `tables/${venue.tables[0]}/open-order`,
      ).expect(409);
      expect(messageOf(reserved)).toContain('rezervisan');
      await send('post', `tables/${venue.tables[1]}/open-order`).expect(409);
      expect(await prisma.tableOrder.count()).toBe(0);
    });

    it('poštuje radno vreme i broj mesta', async () => {
      await send('post', `tables/${venue.tables[2]}/open-order`, {
        guestCount: 3,
      }).expect(400);
      // Zatvoreno sada, bez obzira na to kada se test pokrene.
      const hour = (offset: number) =>
        `${String((new Date().getUTCHours() + 1 + offset + 24) % 24).padStart(2, '0')}:00`;
      await prisma.restaurant.update({
        where: { id: venue.id },
        data: { openingTime: hour(6), closingTime: hour(8) },
      });
      await send('post', `tables/${venue.tables[0]}/open-order`).expect(409);
      expect(await prisma.reservation.count()).toBe(0);
    });

    it('istovremeno se otvara samo jedan račun', async () => {
      const responses = await Promise.all(
        [venue.staff, venue.admin, venue.staff, venue.admin].map((auth) =>
          send('post', `tables/${venue.tables[0]}/open-order`, {}, auth),
        ),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([
        201, 409, 409, 409,
      ]);
      expect(await prisma.reservation.count()).toBe(1);
      await expect(
        prisma.tableOrder.create({
          data: {
            restaurantId: venue.id,
            tableId: venue.tables[0],
            openedByUserId: venue.staffId,
          },
        }),
      ).rejects.toThrow();
    });
  });

  describe('stavke', () => {
    it('spaja istu stavku, a napomenu drži odvojeno', async () => {
      const { id } = await open();
      await add(id, venue.coffee);
      await add(id, venue.coffee, { note: 'bez šećera' });
      const order = await add(id, venue.coffee, { quantity: 2 });
      expect(order.items.map(({ quantity, note }) => [quantity, note])).toEqual(
        [
          [3, null],
          [1, 'bez šećera'],
        ],
      );
      expect(order.totalRsd).toBe(720);
    });

    it('čuva staru cenu i naziv posle izmene cenovnika', async () => {
      const { id } = await open();
      await add(id, venue.coffee);
      await http()
        .patch(`/menu/my/items/${venue.coffee}`)
        .set(venue.admin)
        .send({ priceRsd: 200, name: 'Espreso dupli' })
        .expect(200);
      const order = await add(id, venue.coffee);
      expect(
        order.items.map(({ itemNameSnapshot, unitPriceRsd }) => [
          itemNameSnapshot,
          unitPriceRsd,
        ]),
      ).toEqual([
        ['Espreso', 180],
        ['Espreso dupli', 200],
      ]);
      expect(order.totalRsd).toBe(380);
    });

    it('skida i vraća zalihe', async () => {
      const { id } = await open();
      const order = await add(id, venue.beer, { quantity: 2 });
      expect(await stock()).toBe(1);
      const item = `orders/${id}/items/${order.items[0].id}`;

      await ok('patch', item, { quantity: 3 });
      expect(await stock()).toBe(0);
      const refused = await send('patch', item, { quantity: 4 }).expect(409);
      expect(messageOf(refused)).toContain('nema na stanju');
      await send('post', `orders/${id}/items`, {
        menuItemId: venue.beer,
      }).expect(409);

      await ok('patch', item, { quantity: 1, note: 'hladno' });
      expect(await stock()).toBe(2);
      const empty = await ok('delete', item);
      expect(empty).toMatchObject({ totalRsd: 0, items: [] });
      expect(await stock()).toBe(3);
      await send('delete', item).expect(404);
    });

    it('vraća samo ono što je zaista skinuto', async () => {
      const { id } = await open();
      await prisma.menuItem.update({
        where: { id: venue.beer },
        data: { trackStock: false },
      });
      await add(id, venue.beer, { quantity: 2 });
      await prisma.menuItem.update({
        where: { id: venue.beer },
        data: { trackStock: true },
      });
      const order = await add(id, venue.beer);
      expect(await stock()).toBe(2);
      await ok('delete', `orders/${id}/items/${order.items[0].id}`);
      expect(await stock()).toBe(3);
    });

    it('poslednji komad dobija samo jedan sto', async () => {
      await prisma.menuItem.update({
        where: { id: venue.beer },
        data: { stockQuantity: 1 },
      });
      const orders = [await open(0), await open(1)];
      const responses = await Promise.all(
        orders.map(({ id }) =>
          send('post', `orders/${id}/items`, { menuItemId: venue.beer }),
        ),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await stock()).toBe(0);
    });

    it('istovremeno kucanje na isti račun ne gubi stavke', async () => {
      const { id } = await open();
      await Promise.all(Array.from({ length: 6 }, () => add(id, venue.coffee)));
      const [order] = (await state()).orders;
      expect(order.items).toHaveLength(1);
      expect(order).toMatchObject({ totalRsd: 6 * 180 });
    });

    it('odbija nedostupan i obrisan artikal i pogrešnu količinu', async () => {
      const { id } = await open();
      for (const quantity of [0, -1, 1.5, 1000]) {
        await send('post', `orders/${id}/items`, {
          menuItemId: venue.coffee,
          quantity,
        }).expect(400);
      }
      await prisma.menuItem.update({
        where: { id: venue.coffee },
        data: { isAvailable: false },
      });
      const path = `orders/${id}/items`;
      await send('post', path, { menuItemId: venue.coffee }).expect(409);
      await prisma.menuItem.update({
        where: { id: venue.coffee },
        data: { isAvailable: true, archivedAt: new Date() },
      });
      await send('post', path, { menuItemId: venue.coffee }).expect(409);
    });
  });

  describe('naplata', () => {
    it('zaključava iznos sa popustom i oslobađa sto', async () => {
      const order = await open();
      await add(order.id, venue.coffee, { quantity: 3 });
      const response = await send(
        'post',
        `orders/${order.id}/close`,
        { paymentMethod: 'CARD', discountPercent: 15, expectedTotalRsd: 459 },
        venue.admin,
      ).expect(200);
      expect(response.body).toMatchObject({
        status: 'PAID',
        paymentMethod: 'CARD',
        discountPercent: 15,
        totalRsd: 459,
        closedBy: 'Radnik ADMIN',
      });
      expect((await reservationOf(order)).status).toBe('COMPLETED');
      expect(await publicStatus()).toBe('FREE');
      expect((await state()).orders).toEqual([]);

      const again = await pay(order.id).expect(409);
      expect(messageOf(again)).toContain('već naplaćen');
      await send('post', `orders/${order.id}/items`, {
        menuItemId: venue.coffee,
      }).expect(409);
      await send('post', `orders/${order.id}/cancel`).expect(409);
      await open();
    });

    it('odbija prazan račun, pogrešan popust i promenjen iznos', async () => {
      const { id } = await open();
      await pay(id).expect(409);
      await add(id, venue.coffee);
      await send('post', `orders/${id}/close`).expect(400);
      for (const discountPercent of [-1, 101, 5.5]) {
        await pay(id, { discountPercent }).expect(400);
      }
      await add(id, venue.coffee);
      const changed = await pay(id, { expectedTotalRsd: 180 }).expect(409);
      expect(messageOf(changed)).toContain('promenjen');
      await pay(id, { expectedTotalRsd: 360 }).expect(200);
    });

    it('dodavanje tokom naplate ne ostaje van plaćenog iznosa', async () => {
      for (let round = 0; round < 5; round++) {
        const { id } = await open();
        await add(id, venue.coffee);
        const [paid, added] = await Promise.all([
          pay(id, { expectedTotalRsd: 180 }),
          send('post', `orders/${id}/items`, { menuItemId: venue.coffee }),
        ]);
        expect([
          [200, 409],
          [409, 201],
        ]).toContainEqual([paid.status, added.status]);
        if (paid.status !== 200) await pay(id).expect(200);
      }
    });

    it('dve kase ne mogu da naplate isti račun', async () => {
      const { id } = await open();
      await add(id, venue.coffee);
      const responses = await Promise.all([pay(id), pay(id)]);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    });

    it('baza ne dozvoljava plaćen račun bez načina plaćanja', async () => {
      const { id } = await open();
      await expect(
        prisma.tableOrder.update({
          where: { id },
          data: {
            status: OrderStatus.PAID,
            closedAt: new Date(),
            closedByUserId: venue.staffId,
          },
        }),
      ).rejects.toThrow();
    });
  });

  describe('poništavanje', () => {
    it('prazan račun poništava konobar i sto je opet slobodan', async () => {
      const order = await open();
      await ok('post', `orders/${order.id}/cancel`);
      expect((await reservationOf(order)).status).toBe('CANCELLED');
      expect(await publicStatus()).toBe('FREE');
    });

    it('račun sa stavkama poništava samo administrator, uz zalihe', async () => {
      const { id } = await open();
      await add(id, venue.beer, { quantity: 2 });
      await send('post', `orders/${id}/cancel`).expect(403);
      expect(await stock()).toBe(1);
      await ok('post', `orders/${id}/cancel`, {}, venue.admin);
      expect(await stock()).toBe(3);
    });

    it('gost koji je već sedeo ostaje za stolom', async () => {
      const guest = await reserve(0, -30, 60, ReservationStatus.SEATED);
      const { id } = await open();
      await ok('post', `orders/${id}/cancel`);
      expect(await publicStatus()).toBe('OCCUPIED');
      expect((await open()).reservationId).toBe(guest.id);
    });
  });

  describe('prebacivanje', () => {
    const transfer = (order: OrderDto, index: number) =>
      send('post', `orders/${order.id}/transfer`, {
        tableId: venue.tables[index],
      });

    it('seli račun i gosta', async () => {
      const order = await open();
      await add(order.id, venue.coffee);
      const moved = await transfer(order, 1).expect(200);
      expect(moved.body).toMatchObject({ tableNumber: 2, totalRsd: 180 });
      expect((await reservationOf(order)).tableId).toBe(venue.tables[1]);
      expect(await publicStatus(0)).toBe('FREE');
      expect(await publicStatus(1)).toBe('OCCUPIED');
    });

    it('odbija isti, zauzet, rezervisan i premali sto', async () => {
      const guest = await reserve(0, -10, 60, ReservationStatus.SEATED, 4);
      const order = await open();
      await transfer(order, 0).expect(409);
      expect(messageOf(await transfer(order, 2).expect(409))).toContain(
        'najviše 2',
      );
      const busy = await open(1);
      await transfer(order, 1).expect(409);
      await ok('post', `orders/${busy.id}/cancel`);
      await reserve(1, 5, 60);
      await transfer(order, 1).expect(409);
      expect((await reservationOf(order)).tableId).toBe(guest.tableId);
    });

    it('skraćuje boravak kada na novom stolu sledi rezervacija', async () => {
      const next = await reserve(1, 45, 120);
      const order = await open();
      await ok('post', `orders/${order.id}/transfer`, {
        tableId: venue.tables[1],
        acknowledgedReservationId: next.id,
      });
      expect((await reservationOf(order)).endTime).toEqual(next.startTime);
    });

    it('dva računa ne mogu na isti sto', async () => {
      const orders = [await open(0), await open(1)];
      const responses = await Promise.all(orders.map((o) => transfer(o, 2)));
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    });

    it('radi i kada je gost ostao duže, a novi sto je imao gosta', async () => {
      await reserve(1, -120, -30, ReservationStatus.WALK_IN);
      const order = await open();
      await overstay(order);
      await transfer(order, 1).expect(200);
      expect(await publicStatus(0)).toBe('FREE');
      expect(await publicStatus(1)).toBe('OCCUPIED');
    });
  });

  describe('gost sa otvorenim računom', () => {
    it('drži sto zauzetim i posle predviđenog vremena', async () => {
      const order = await open();
      await add(order.id, venue.coffee);
      await overstay(order);
      expect(await publicStatus()).toBe('OCCUPIED');
      const { tables, reservations } = await state();
      expect(tables[0]).toMatchObject({
        status: 'OCCUPIED',
        occupiedUntil: null,
      });
      expect(reservations.map(({ id }) => id)).toEqual([order.reservationId]);

      const now = {
        restaurantId: venue.id,
        tableId: venue.tables[0],
        guestCount: 2,
      };
      await http()
        .post('/reservations/walk-in')
        .set(venue.staff)
        .send(now)
        .expect(409);
      await http()
        .post('/reservations/hold')
        .send({ ...now, startTime: minutes(5).toISOString() })
        .expect(409);
      // Kasniji termin je i dalje slobodan za rezervaciju.
      await http()
        .post('/reservations/hold')
        .send({ ...now, startTime: minutes(180).toISOString() })
        .expect(201);

      await pay(order.id).expect(200);
      expect(await publicStatus()).toBe('FREE');
    });

    it('sledeći gost ne može da sedne dok račun nije plaćen', async () => {
      const order = await open();
      await add(order.id, venue.coffee);
      await overstay(order);
      const next = await reserve(0, -1, 90);
      const seat = () =>
        http()
          .patch(`/reservations/${next.id}/status`)
          .set(venue.staff)
          .send({ status: 'SEATED' });
      expect(messageOf(await seat().expect(409))).toContain('otvoren račun');
      await pay(order.id).expect(200);
      await seat().expect(200);
    });

    it('sto se ne oslobađa iz Konobar panela', async () => {
      const order = await open();
      const finish = (status: string) =>
        http()
          .patch(`/reservations/${order.reservationId}/status`)
          .set(venue.staff)
          .send({ status });
      expect(messageOf(await finish('COMPLETED').expect(409))).toContain(
        'POS kasi',
      );
      await finish('CANCELLED').expect(409);
      expect((await reservationOf(order)).status).toBe('WALK_IN');
    });

    it('sto se ne briše u editoru', async () => {
      const order = await open(2);
      await overstay(order);
      const layout = await http()
        .get('/restaurants/my/layout')
        .set(venue.admin)
        .expect(200);
      const [zone] = layout.body as {
        id: string;
        layoutVersion: number;
        tables: { id: string }[];
      }[];
      const response = await http()
        .put(`/restaurants/my/zones/${zone.id}/layout`)
        .set(venue.admin)
        .send({
          version: zone.layoutVersion,
          tables: zone.tables.filter(({ id }) => id !== venue.tables[2]),
          deletedIds: [venue.tables[2]],
          fixtures: [],
        })
        .expect(409);
      expect(messageOf(response)).toContain('otvoren račun');
    });

    it('radnik sa računima se ne briše, a može da se deaktivira', async () => {
      const { id } = await open();
      await ok('post', `orders/${id}/cancel`, {}, venue.admin);
      const url = `/restaurants/my/staff/${venue.staffId}`;
      const refused = await http().delete(url).set(venue.admin).expect(409);
      expect(messageOf(refused)).toContain('Deaktiviraj');
      await http()
        .patch(url)
        .set(venue.admin)
        .send({ active: false })
        .expect(200);
    });

    it('brisanje lokala ne odnosi istoriju računa', async () => {
      await add((await open()).id, venue.coffee);
      await expect(
        prisma.restaurant.delete({ where: { id: venue.id } }),
      ).rejects.toThrow();
      expect(await prisma.tableOrderItem.count()).toBe(1);
    });
  });

  describe('događaji', () => {
    async function listen() {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const socket = io(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
      });
      sockets.push(socket);
      const updates: unknown[] = [];
      const statuses: TableStatusChangedEvent[] = [];
      socket.on('posOrderUpdated', (event) => updates.push(event));
      socket.on('tableStatusChanged', (event: TableStatusChangedEvent) =>
        statuses.push(event),
      );
      await socket.emitWithAck('joinRestaurant', { restaurantId: venue.id });
      return { updates, statuses };
    }
    const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

    it('mapa se menja odmah, a javna soba ne dobija iznose', async () => {
      const { updates, statuses } = await listen();
      const order = await open();
      await add(order.id, venue.coffee);
      await overstay(order);
      await pay(order.id).expect(200);
      await settle();
      expect(updates).toEqual(
        Array.from({ length: 3 }, () => ({ restaurantId: venue.id })),
      );
      expect(statuses.map(({ status, reason }) => [status, reason])).toEqual([
        ['OCCUPIED', 'WALK_IN'],
        ['FREE', 'COMPLETED'],
      ]);
      // I posle prekoračenja događaj obuhvata sadašnji trenutak.
      expect(Date.parse(statuses[1].endTime)).toBeGreaterThan(Date.now());
    });

    it('prebacivanje javlja oba stola', async () => {
      const order = await open();
      const { statuses } = await listen();
      await ok('post', `orders/${order.id}/transfer`, {
        tableId: venue.tables[1],
      });
      await settle();
      expect(statuses.map(({ tableId, status }) => [tableId, status])).toEqual([
        [venue.tables[0], 'FREE'],
        [venue.tables[1], 'OCCUPIED'],
      ]);
    });

    it('izmena cenovnika osvežava kase, a odbijena ne', async () => {
      const { updates } = await listen();
      const patch = (priceRsd: number) =>
        http()
          .patch(`/menu/my/items/${venue.coffee}`)
          .set(venue.admin)
          .send({ priceRsd });
      await patch(-1).expect(400);
      await patch(190).expect(200);
      await http()
        .get('/pos/state')
        .set(venue.staff)
        .expect(200)
        .expect(({ body }) =>
          expect((body as PosStateDto).menu[0].items[0].priceRsd).toBe(190),
        );
      await settle();
      expect(updates).toEqual([{ restaurantId: venue.id }]);
    });
  });
});
