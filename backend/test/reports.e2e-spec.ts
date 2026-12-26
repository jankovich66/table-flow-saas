import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { Prisma } from '../src/generated/prisma/client';
import {
  OrderStatus,
  PaymentMethod,
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import type { OrderDto, PosStateDto } from '../src/pos/dto/pos.dto';
import type { ReportDto } from '../src/pos/dto/report.dto';
import { PrismaService } from '../src/prisma/prisma.service';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';

type Auth = { Authorization: string };

const minutes = (count: number) => new Date(Date.now() + count * 60_000);
const messageOf = (response: { body: unknown }) =>
  (response.body as { message: string }).message;

describe('Zaštita rezervacija i izveštaji (e2e)', () => {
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
    for (let index = 0; index < 12; index++) {
      const item = await prisma.menuItem.create({
        data: {
          restaurantId: id,
          categoryId: category.id,
          name: `Artikal ${index}`,
          priceRsd: 100,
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

  function reserve(
    index: number,
    from: number,
    to: number,
    data: Partial<Prisma.ReservationUncheckedCreateInput> = {},
  ) {
    return prisma.reservation.create({
      data: {
        restaurantId: venue.id,
        tableId: venue.tables[index],
        startTime: minutes(from),
        endTime: minutes(to),
        guestCount: 3,
        guestName: 'Ana',
        guestPhone: '+381600000000',
        status: ReservationStatus.CONFIRMED,
        ...data,
      },
    });
  }

  const open = (index: number, acknowledgedReservationId?: string) =>
    http()
      .post(`/pos/tables/${venue.tables[index]}/open-order`)
      .set(venue.staff.auth)
      .send({ acknowledgedReservationId });

  const reassign = (
    id: string,
    tableId: string,
    auth: Auth = venue.staff.auth,
  ) =>
    http()
      .patch(`/reservations/${id}/reassign-table`)
      .set(auth)
      .send({ tableId });

  describe('otvaranje računa pred rezervaciju', () => {
    it('traži potvrdu baš za tu rezervaciju u naredna 2 sata', async () => {
      const next = await reserve(0, 119, 200);
      const refused = await open(0).expect(409);
      expect(messageOf(refused)).toContain('ima rezervaciju u');
      await open(0, other.id).expect(409);
      expect(await prisma.tableOrder.count()).toBe(0);
      await open(0, next.id).expect(201);
    });

    it('posle 2 sata potvrda nije potrebna', async () => {
      await reserve(0, 122, 200);
      await open(0).expect(201);
    });

    it('na manje od 20 minuta odbija i uz potvrdu', async () => {
      const soon = await reserve(0, 19, 100);
      const refused = await open(0, soon.id).expect(409);
      expect(messageOf(refused)).toContain('drugi slobodan sto');
      const later = await reserve(1, 21, 100);
      await open(1, later.id).expect(201);
    });

    it('važi i za sto na koji se račun prebacuje', async () => {
      const { id } = (await open(1).expect(201)).body as OrderDto;
      const next = await reserve(0, 60, 120);
      const transfer = (acknowledgedReservationId?: string) =>
        http()
          .post(`/pos/orders/${id}/transfer`)
          .set(venue.staff.auth)
          .send({ tableId: venue.tables[0], acknowledgedReservationId });
      await transfer().expect(409);
      await transfer(next.id).expect(200);
    });

    it('kasa unapred dobija rezervacije na čekanju', async () => {
      const late = await reserve(0, -10, 60);
      const next = await reserve(1, 100, 200);
      await reserve(2, 130, 200);
      await reserve(2, 10, 60, { status: ReservationStatus.CANCELLED });
      const response = await http()
        .get('/pos/state')
        .set(venue.staff.auth)
        .expect(200);
      expect(
        (response.body as PosStateDto).upcoming.map(({ id }) => id),
      ).toEqual([late.id, next.id]);
    });
  });

  describe('prebacivanje rezervacije', () => {
    it('menja samo sto i javlja oba stola', async () => {
      const { port } = app.getHttpServer().address() as AddressInfo;
      socket = io(`http://127.0.0.1:${port}`, { transports: ['websocket'] });
      const events: TableStatusChangedEvent[] = [];
      socket.on('tableStatusChanged', (event: TableStatusChangedEvent) =>
        events.push(event),
      );
      await socket.emitWithAck('joinRestaurant', { restaurantId: venue.id });

      const before = await reserve(0, 15, 100);
      await reassign(before.id, venue.tables[1], venue.admin.auth).expect(200);
      const after = await prisma.reservation.findUniqueOrThrow({
        where: { id: before.id },
      });
      expect(after).toEqual({
        ...before,
        tableId: venue.tables[1],
        updatedAt: after.updatedAt,
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(
        events.map(({ tableId, status, reason }) => [tableId, status, reason]),
      ).toEqual([
        [venue.tables[0], 'FREE', 'TRANSFERRED'],
        [venue.tables[1], 'RESERVED', 'TRANSFERRED'],
      ]);
      expect(JSON.stringify(events)).not.toContain('Ana');
    });

    it('odbija isti, zauzet i premali sto', async () => {
      const { id } = await reserve(0, 60, 120);
      await reassign(id, venue.tables[0]).expect(409);
      expect(
        messageOf(await reassign(id, venue.tables[2]).expect(409)),
      ).toContain('najviše 2');
      const taken = await reserve(1, 100, 160);
      await reassign(id, venue.tables[1]).expect(409);
      await prisma.reservation.update({
        where: { id: taken.id },
        data: { startTime: minutes(121) },
      });
      await reassign(id, venue.tables[1]).expect(200);
    });

    it('seli samo potvrđenu rezervaciju koja nije istekla', async () => {
      for (const status of [
        ReservationStatus.SEATED,
        ReservationStatus.WALK_IN,
        ReservationStatus.CANCELLED,
        ReservationStatus.NO_SHOW,
      ]) {
        const { id } = await reserve(0, -30, 60, { status });
        await reassign(id, venue.tables[1]).expect(409);
        await prisma.reservation.delete({ where: { id } });
      }
      const past = await reserve(0, -90, -30);
      await reassign(past.id, venue.tables[1]).expect(409);
      const late = await reserve(0, -10, 60);
      await reassign(late.id, venue.tables[1]).expect(200);
    });

    it('ne ide na sto sa gostom koji nije platio', async () => {
      const { reservationId } = (await open(1).expect(201)).body as OrderDto;
      await prisma.reservation.update({
        where: { id: reservationId! },
        data: { startTime: minutes(-180), endTime: minutes(-60) },
      });
      const { id } = await reserve(0, 10, 60);
      await reassign(id, venue.tables[1]).expect(409);
    });

    it('zahteva prijavu i svoj lokal', async () => {
      const { id } = await reserve(0, 60, 120);
      await http()
        .patch(`/reservations/${id}/reassign-table`)
        .send({ tableId: venue.tables[1] })
        .expect(401);
      await reassign(id, venue.tables[1], other.admin.auth).expect(403);
      await reassign(id, other.tables[0]).expect(404);
      await reassign(id, 'nije-uuid').expect(400);
    });

    it('istovremeno na isti sto prelazi samo jedna', async () => {
      const first = await reserve(0, 60, 120, { guestCount: 2 });
      const second = await reserve(1, 60, 120, { guestCount: 2 });
      const responses = await Promise.all(
        [first, second].map(({ id }) => reassign(id, venue.tables[2])),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    });

    it('istovremeni dolazak gosta ne ostaje na starom stolu', async () => {
      for (let round = 0; round < 5; round++) {
        const { id } = await reserve(0, 5, 60);
        const [seated] = await Promise.all([
          http()
            .patch(`/reservations/${id}/status`)
            .set(venue.staff.auth)
            .send({ status: 'SEATED' }),
          reassign(id, venue.tables[1]),
        ]);
        const { status, tableId } = await prisma.reservation.findUniqueOrThrow({
          where: { id },
        });
        expect([
          [200, 'SEATED', venue.tables[0]],
          [200, 'SEATED', venue.tables[1]],
          [409, 'CONFIRMED', venue.tables[1]],
        ]).toContainEqual([seated.status, status, tableId]);
        await prisma.reservation.delete({ where: { id } });
      }
    });
  });

  describe('izveštaj', () => {
    const report = (
      query: { from?: string; to?: string } = {},
      auth: Auth = venue.admin.auth,
    ) => http().get('/pos/reports').query(query).set(auth);
    const day = async (from: string, to = from) =>
      (await report({ from, to }).expect(200)).body as ReportDto;

    interface Bill {
      closedAt: string;
      lines: [item: number, quantity: number, price: number][];
      discountPercent?: number;
      paymentMethod?: PaymentMethod;
      closedBy?: string;
      status?: OrderStatus;
      at?: typeof venue;
    }

    async function bill({
      closedAt,
      lines,
      discountPercent = 0,
      paymentMethod = PaymentMethod.CASH,
      closedBy,
      status = OrderStatus.PAID,
      at = venue,
    }: Bill) {
      const subtotal = lines.reduce((sum, [, q, price]) => sum + q * price, 0);
      const closed = status !== OrderStatus.OPEN;
      await prisma.tableOrder.create({
        data: {
          restaurantId: at.id,
          tableId: at.tables[0],
          openedByUserId: at.staff.id,
          openedAt: new Date(Date.parse(closedAt) - 60_000),
          status,
          discountPercent,
          totalRsd: Math.round((subtotal * (100 - discountPercent)) / 100),
          ...(closed && {
            closedAt: new Date(closedAt),
            closedByUserId: closedBy ?? at.staff.id,
          }),
          ...(status === OrderStatus.PAID && { paymentMethod }),
          items: {
            create: lines.map(([item, quantity, unitPriceRsd]) => ({
              menuItem: {
                connect: {
                  id_restaurantId: {
                    id: at.items[item],
                    restaurantId: at.id,
                  },
                },
              },
              itemNameSnapshot: `Artikal ${item}`,
              quantity,
              unitPriceRsd,
            })),
          },
        },
      });
    }

    it('zbirovi se slažu po svim podelama', async () => {
      const noon = '2027-01-15T11:00:00Z';
      await bill({ closedAt: noon, lines: [[0, 3, 180]], discountPercent: 15 });
      await bill({
        closedAt: noon,
        lines: [
          [0, 1, 200],
          [1, 2, 300],
        ],
        paymentMethod: PaymentMethod.CARD,
        closedBy: venue.admin.id,
      });
      await bill({
        closedAt: noon,
        lines: [[1, 1, 300]],
        discountPercent: 100,
        paymentMethod: PaymentMethod.OTHER,
      });
      // Ne ulaze: poništen, otvoren i tuđ račun.
      await bill({
        closedAt: noon,
        lines: [[2, 9, 100]],
        status: OrderStatus.CANCELLED,
      });
      await bill({
        closedAt: noon,
        lines: [[2, 5, 100]],
        status: OrderStatus.OPEN,
      });
      await bill({ closedAt: noon, lines: [[2, 7, 100]], at: other });

      expect(await day('2027-01-15')).toEqual({
        from: '2027-01-15',
        to: '2027-01-15',
        dayStartsAt: '00:00',
        totals: {
          revenueRsd: 1259,
          paidOrders: 3,
          averageRsd: 420,
          discountRsd: 381,
        },
        payments: { CASH: 459, CARD: 800, OTHER: 0 },
        staff: [
          {
            userId: venue.admin.id,
            name: 'Radnik ADMIN',
            revenueRsd: 800,
            paidOrders: 1,
            payments: { CASH: 0, CARD: 800, OTHER: 0 },
            openedOrders: 0,
          },
          {
            userId: venue.staff.id,
            name: 'Radnik STAFF',
            revenueRsd: 459,
            paidOrders: 2,
            payments: { CASH: 459, CARD: 0, OTHER: 0 },
            openedOrders: 4,
          },
        ],
        topItems: [
          {
            menuItemId: venue.items[0],
            name: 'Artikal 0',
            quantity: 4,
            revenueRsd: 740,
          },
          {
            menuItemId: venue.items[1],
            name: 'Artikal 1',
            quantity: 3,
            revenueRsd: 900,
          },
        ],
        reservations: {
          confirmed: 0,
          seated: 0,
          walkIn: 0,
          noShow: 0,
          cancelled: 0,
        },
        openOrders: { count: 1, totalRsd: 500 },
      });
    });

    it('najviše 10 artikala, a popust računa sve', async () => {
      await bill({
        closedAt: '2027-01-15T11:00:00Z',
        lines: venue.items.map((_, index) => [index, index + 1, 100]),
        discountPercent: 10,
      });
      const { topItems, totals } = await day('2027-01-15');
      expect(topItems.map(({ quantity }) => quantity)).toEqual([
        12, 11, 10, 9, 8, 7, 6, 5, 4, 3,
      ]);
      expect(totals).toMatchObject({ revenueRsd: 7020, discountRsd: 780 });
    });

    it('dan se deli u ponoć po lokalnom vremenu', async () => {
      await bill({ closedAt: '2027-01-15T22:59:59Z', lines: [[0, 1, 100]] });
      await bill({ closedAt: '2027-01-15T23:00:00Z', lines: [[0, 1, 200]] });
      expect((await day('2027-01-15')).totals.revenueRsd).toBe(100);
      expect((await day('2027-01-16')).totals.revenueRsd).toBe(200);
      expect((await day('2027-01-15', '2027-01-16')).totals.revenueRsd).toBe(
        300,
      );
    });

    it('noćni račun ostaje u danu kada je smena počela', async () => {
      await prisma.restaurant.update({
        where: { id: venue.id },
        data: { openingTime: '18:00', closingTime: '02:00' },
      });
      await bill({ closedAt: '2027-01-15T23:30:00Z', lines: [[0, 1, 100]] });
      await bill({ closedAt: '2027-01-16T01:20:00Z', lines: [[0, 1, 200]] });
      const { totals, dayStartsAt } = await day('2027-01-15');
      expect(totals.revenueRsd).toBe(300);
      expect(dayStartsAt).toBe('18:00');
      expect((await day('2027-01-16')).totals.revenueRsd).toBe(0);
    });

    it('razlikuje goste sa rezervacijom i bez nje i posle odlaska', async () => {
      const { reservationId } = (await open(2).expect(201)).body as OrderDto;
      await prisma.reservation.update({
        where: { id: reservationId! },
        data: { status: ReservationStatus.COMPLETED },
      });
      await http()
        .post('/reservations/walk-in')
        .set(venue.staff.auth)
        .send({
          restaurantId: venue.id,
          tableId: venue.tables[1],
          guestCount: 2,
        })
        .expect(201);
      const add = (
        status: ReservationStatus,
        data: Partial<Prisma.ReservationUncheckedCreateInput> = {},
      ) =>
        reserve(0, 0, 1, {
          status,
          startTime: new Date(),
          endTime: minutes(1),
          ...data,
        });
      await add(ReservationStatus.COMPLETED);
      await add(ReservationStatus.NO_SHOW);
      await add(ReservationStatus.CANCELLED);
      // Zaključavanje koje gost nije potvrdio.
      await add(ReservationStatus.CANCELLED, {
        guestName: null,
        guestPhone: null,
      });
      await add(ReservationStatus.CONFIRMED);
      const response = await report().expect(200);
      expect((response.body as ReportDto).reservations).toEqual({
        confirmed: 1,
        seated: 1,
        walkIn: 2,
        noShow: 1,
        cancelled: 1,
      });
    });

    it('odbija neispravan period', async () => {
      for (const query of [
        { from: '2027-02-30' },
        { from: '15.01.2027' },
        { from: '2027-01-16', to: '2027-01-15' },
        { from: '2026-01-01', to: '2027-01-02' },
      ]) {
        await report(query).expect(400);
      }
      await report({ from: '2027-01-01', to: '2027-12-31' }).expect(200);
    });

    it('vidi ga samo administrator', async () => {
      await http().get('/pos/reports').expect(401);
      await report({}, venue.staff.auth).expect(403);
      const response = await report({}, other.admin.auth).expect(200);
      expect((response.body as ReportDto).staff).toEqual([]);
    });
  });
});
