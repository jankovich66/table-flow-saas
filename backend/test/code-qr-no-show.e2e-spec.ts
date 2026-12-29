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
  CheckInMethod,
  PaymentMethod,
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import type { LoginResponseDto } from '../src/auth/dto/auth.dto';
import type { OrderDto } from '../src/pos/dto/pos.dto';
import type { StaffReservationDto } from '../src/reservations/dto/staff-reservation.dto';
import { NoShowService } from '../src/reservations/no-show.service';
import type { TableQrDto } from '../src/table-qr/dto/table-qr.dto';
import { PrismaService } from '../src/prisma/prisma.service';
import type { ConfirmedReservationDto } from '../src/reservations/dto/reservation.dto';
import type { ManagedReservationDto } from '../src/reservations/dto/managed-reservation.dto';
import type { TableStatusChangedEvent } from '../src/realtime/table-status-changed.event';

type Auth = { Authorization: string };

const minutes = (count: number) => new Date(Date.now() + count * 60_000);
const messageOf = (response: { body: unknown }) =>
  (response.body as { message: string }).message;

describe('Kod rezervacije, QR i automatski No-Show (e2e)', () => {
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

  /** Potvrđena rezervacija na prvom stolu; počinje za dati broj minuta. */
  async function book(
    startsIn = 120,
    { at = venue, table = 0, lasts = 120 } = {},
  ) {
    const held = await http()
      .post('/reservations/hold')
      .send({
        restaurantId: at.id,
        tableId: at.tables[table],
        startTime: minutes(180).toISOString(),
        guestCount: 2,
      })
      .expect(201);
    const { id } = held.body as { id: string };
    const confirmed = await http()
      .post(`/reservations/${id}/confirm`)
      .send({ guestName: 'Ana', guestPhone: '+381601234567' })
      .expect(200);
    await prisma.reservation.update({
      where: { id },
      data: {
        startTime: minutes(startsIn),
        endTime: minutes(startsIn + lasts),
      },
    });
    return confirmed.body as ConfirmedReservationDto;
  }
  const saved = (id: string) =>
    prisma.reservation.findUniqueOrThrow({ where: { id } });
  const find = (code: string, auth = venue.staff.auth) =>
    http().post('/reservations/find-by-code').set(auth).send({ code });
  const setStatus = (id: string, status: ReservationStatus) =>
    http()
      .patch(`/reservations/${id}/status`)
      .set(venue.staff.auth)
      .send({ status });
  const releaseOverdue = () => app.get(NoShowService).releaseOverdue();
  const manage = async (token: string) =>
    (await http().get(`/reservations/manage/${token}`).expect(200))
      .body as ManagedReservationDto;

  /** Prethodni gost, sa računom koji traje i kada počne naredni termin. */
  async function openBill(table = 0) {
    const opened = await http()
      .post(`/pos/tables/${venue.tables[table]}/open-order`)
      .set(venue.staff.auth)
      .send({})
      .expect(201);
    const { id, reservationId } = opened.body as OrderDto;
    const added = await http()
      .post(`/pos/orders/${id}/items`)
      .set(venue.staff.auth)
      .send({ menuItemId: venue.items[1], quantity: 2 })
      .expect(201);
    await prisma.reservation.update({
      where: { id: reservationId! },
      data: { startTime: minutes(-200), endTime: minutes(-100) },
    });
    return added.body as OrderDto;
  }
  const minutesLeft = (date: Date | string | null) =>
    Math.abs(Math.round((new Date(date!).getTime() - Date.now()) / 60_000));

  describe('kod', () => {
    it('gost ga dobija pri potvrdi, a konobar po njemu nalazi rezervaciju', async () => {
      const { id, code, manageToken, startTime, arrivalDeadline } =
        await book();
      expect(code).toMatch(/^\d{4}$/);
      expect(
        new Date(arrivalDeadline!).getTime() - new Date(startTime).getTime(),
      ).toBe(15 * 60_000);
      expect((await manage(manageToken)).code).toBe(code);

      const found = await find(`${code.slice(0, 2)} ${code.slice(2)}`).expect(
        200,
      );
      expect(found.body as StaffReservationDto).toMatchObject({
        id,
        tableNumber: 1,
        guestName: 'Ana',
        status: 'CONFIRMED',
      });
      expect(found.body).not.toHaveProperty('code');
      // Pretraga sama ne upisuje dolazak.
      expect((await saved(id)).status).toBe('CONFIRMED');
    });

    it('važi samo u svom lokalu, i kada ga dva lokala imaju', async () => {
      const mine = await book();
      const theirs = await book(120, { at: other });
      await prisma.reservation.updateMany({ data: { code: '4958' } });
      const body = async (auth: Auth) =>
        ((await find('4958', auth).expect(200)).body as { id: string }).id;
      expect(await body(venue.staff.auth)).toBe(mine.id);
      expect(await body(other.staff.auth)).toBe(theirs.id);
    });

    it('dva aktivna gosta istog lokala ne mogu da imaju isti kod', async () => {
      const first = await book();
      const second = await book(120, { table: 1 });
      expect(first.code).not.toBe(second.code);
      await expect(
        prisma.reservation.update({
          where: { id: second.id },
          data: { code: first.code },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await prisma.reservation.update({
        where: { id: first.id },
        data: { status: 'COMPLETED' },
      });
      await prisma.reservation.update({
        where: { id: second.id },
        data: { code: first.code },
      });
    });

    it('odbija neispravan kod i neprijavljene, a PIN radnik sme', async () => {
      const { code } = await book();
      await http()
        .post('/reservations/find-by-code')
        .send({ code })
        .expect(401);
      for (const bad of ['49', '49585', 'abcd', '']) {
        await find(bad).expect(400);
      }
      await find(code === '4958' ? '4959' : '4958').expect(404);

      await http()
        .patch(`/restaurants/my/staff/${venue.staff.id}/pin`)
        .set(venue.admin.auth)
        .send({ pin: '7391' });
      const pin = await http()
        .post('/pos/operator')
        .set(venue.admin.auth)
        .send({ pin: '7391' })
        .expect(200);
      const { accessToken } = pin.body as LoginResponseDto;
      const auth = { Authorization: `Bearer ${accessToken}` };
      await find(code, auth).expect(200);
      await http().get('/restaurants/my/table-qr').set(auth).expect(403);
    });

    it('kod i QR token nisu ni u jednom spisku, mapi ni događaju', async () => {
      const events = await listen();
      const { id, code } = await book(10);
      const { qrToken } = await prisma.restaurantTable.findUniqueOrThrow({
        where: { id: venue.tables[0] },
        select: { qrToken: true },
      });
      const date = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Belgrade',
      }).format(minutes(10));
      const texts = [
        JSON.stringify(await events()),
        (
          await http()
            .get('/restaurants/prvi/availability')
            .query({ dateTime: minutes(10).toISOString() })
            .expect(200)
        ).text,
        (await http().get('/restaurants').expect(200)).text,
      ];
      for (const path of [
        '/pos/state',
        `/reservations?date=${date}`,
        '/restaurants/my',
      ]) {
        const response = await http().get(path).set(venue.admin.auth);
        expect(response.status).toBe(200);
        texts.push(response.text);
      }
      texts.push((await setStatus(id, 'SEATED').expect(200)).text);
      for (const text of texts) {
        expect(text).not.toContain('"code"');
        expect(text).not.toContain(`"${code}"`);
        expect(text).not.toContain('qrToken');
        expect(text).not.toContain(qrToken);
      }
    });
  });

  describe('automatski No-Show', () => {
    it('oslobađa sto tek posle roka i javlja mapi', async () => {
      const { id } = await book(-14);
      expect(await releaseOverdue()).toEqual([]);
      const events = await listen();
      await prisma.reservation.update({
        where: { id },
        data: { startTime: minutes(-16) },
      });
      expect(await releaseOverdue()).toHaveLength(1);
      expect((await saved(id)).status).toBe('NO_SHOW');
      expect(await events()).toMatchObject([
        { tableId: venue.tables[0], status: 'FREE', reason: 'NO_SHOW' },
      ]);
      expect(await releaseOverdue()).toEqual([]);
    });

    it('poštuje rok lokala i može da se isključi', async () => {
      const settings = (changes: Record<string, unknown>) =>
        http().patch('/restaurants/my').set(venue.admin.auth).send(changes);
      const seen = await settings({ noShowGraceMinutes: 30 }).expect(200);
      expect(seen.body).toMatchObject({
        noShowGraceMinutes: 30,
        qrCheckInEnabled: false,
      });
      const { id, manageToken } = await book(-25);
      expect(await releaseOverdue()).toEqual([]);
      expect(minutesLeft((await manage(manageToken)).arrivalDeadline)).toBe(5);
      await settings({ noShowGraceMinutes: null }).expect(200);
      await prisma.reservation.update({
        where: { id },
        data: { startTime: minutes(-90) },
      });
      expect(await releaseOverdue()).toEqual([]);
      expect((await manage(manageToken)).arrivalDeadline).toBeNull();
      await settings({ noShowGraceMinutes: 10 }).expect(200);
      expect(await releaseOverdue()).toHaveLength(1);
      for (const noShowGraceMinutes of [4, 121, 7.5, 'x']) {
        await settings({ noShowGraceMinutes }).expect(400);
      }
      await settings({ qrCheckInEnabled: null }).expect(400);
      const publicList = await http().get('/restaurants').expect(200);
      expect(publicList.text).not.toContain('noShowGraceMinutes');
    });

    it('ne dira rezervacije bez koda, buduće ni goste za stolom', async () => {
      const old = await book(-60);
      await prisma.reservation.update({
        where: { id: old.id },
        data: { code: null },
      });
      await book(30, { table: 1 });
      const seated = await book(-5, { table: 2 });
      await setStatus(seated.id, 'SEATED').expect(200);
      await prisma.reservation.update({
        where: { id: seated.id },
        data: { startTime: minutes(-60) },
      });
      expect(await releaseOverdue()).toEqual([]);
    });

    it('dolazak i istek u istom trenutku imaju jedan ishod', async () => {
      const { id } = await book(-16);
      const [arrival, released] = await Promise.all([
        setStatus(id, 'SEATED'),
        releaseOverdue(),
      ]);
      const { status } = await saved(id);
      if (arrival.status === 200) {
        expect(status).toBe('SEATED');
      } else {
        expect(arrival.status).toBe(409);
        expect(released).toHaveLength(1);
        expect(status).toBe('NO_SHOW');
      }
    });
  });

  describe('gost posle roka', () => {
    async function missed() {
      const reservation = await book(-20);
      await releaseOverdue();
      return reservation;
    }

    it('može da sedne ako je sto još slobodan', async () => {
      const { id, code, manageToken } = await missed();
      expect(await manage(manageToken)).toMatchObject({
        status: 'NO_SHOW',
        code: null,
      });
      expect((await find(code).expect(200)).body).toMatchObject({
        id,
        status: 'NO_SHOW',
      });
      const events = await listen();
      await setStatus(id, 'SEATED').expect(200);
      expect(await saved(id)).toMatchObject({
        status: 'SEATED',
        checkInMethod: CheckInMethod.STAFF,
      });
      expect(await events()).toMatchObject([
        { status: 'OCCUPIED', reason: 'SEATED' },
      ]);
    });

    it('ne može kada je sto dat drugome ni kada je termin prošao', async () => {
      const { id, code } = await missed();
      const order = await openBill();
      const refused = await setStatus(id, 'SEATED').expect(409);
      expect(messageOf(refused)).toContain('otvoren račun');
      await http()
        .post(`/pos/orders/${order.id}/cancel`)
        .set(venue.admin.auth)
        .expect(200);
      await http()
        .post('/reservations/walk-in')
        .set(venue.staff.auth)
        .send({
          restaurantId: venue.id,
          tableId: venue.tables[0],
          guestCount: 2,
        })
        .expect(201);
      expect(messageOf(await setStatus(id, 'SEATED').expect(409))).toContain(
        'dat drugom gostu',
      );
      await prisma.reservation.update({
        where: { id },
        data: { startTime: minutes(-60), endTime: minutes(-1) },
      });
      await find(code).expect(404);
      await setStatus(id, 'SEATED').expect(409);
    });

    it('njegov kod koji je dobio neko drugi pripada novom gostu', async () => {
      const late = await missed();
      const fresh = await book(120, { table: 1 });
      await prisma.reservation.update({
        where: { id: fresh.id },
        data: { code: late.code },
      });
      expect((await find(late.code).expect(200)).body).toMatchObject({
        id: fresh.id,
      });
      await setStatus(late.id, 'SEATED').expect(200);
    });
  });

  describe('prethodni gost sa računom', () => {
    /** Prethodni gost još nije platio, a termin je počeo pre 40 minuta. */
    async function waitingGuest() {
      const order = await openBill();
      const guest = await book(120, { table: 1 });
      await prisma.reservation.update({
        where: { id: guest.id },
        data: {
          tableId: venue.tables[0],
          startTime: minutes(-40),
          endTime: minutes(80),
        },
      });
      expect(await releaseOverdue()).toEqual([]);
      expect(await manage(guest.manageToken)).toMatchObject({
        waitingForTable: true,
        arrivalDeadline: null,
      });
      return { order, guest };
    }
    const pos = (path: string, body: Record<string, unknown> = {}) =>
      http()
        .post(`/pos/orders/${path}`)
        .set(venue.admin.auth)
        .send(body)
        .expect(200);
    /** Rok je krenuo ispočetka i još nije istekao. */
    async function expectRestarted({
      id,
      manageToken,
    }: ConfirmedReservationDto) {
      expect(await releaseOverdue()).toEqual([]);
      const seen = await manage(manageToken);
      expect(seen.waitingForTable).toBe(false);
      expect(minutesLeft(seen.arrivalDeadline)).toBe(15);
      await prisma.reservation.update({
        where: { id },
        data: { arrivalDeadline: minutes(-1) },
      });
      expect(await releaseOverdue()).toHaveLength(1);
    }

    it('dolazak se odbija dok račun nije zatvoren', async () => {
      const { guest } = await waitingGuest();
      expect(
        messageOf(await setStatus(guest.id, 'SEATED').expect(409)),
      ).toContain('otvoren račun');
    });

    it('naplata daje gostu nov rok', async () => {
      const { order, guest } = await waitingGuest();
      await pos(`${order.id}/close`, { paymentMethod: PaymentMethod.CASH });
      await expectRestarted(guest);
    });

    it('poništen račun daje gostu nov rok', async () => {
      const { order, guest } = await waitingGuest();
      await pos(`${order.id}/cancel`);
      await expectRestarted(guest);
    });

    it('prebačen račun daje gostu nov rok', async () => {
      const { order, guest } = await waitingGuest();
      await pos(`${order.id}/transfer`, { tableId: venue.tables[1] });
      await expectRestarted(guest);
    });

    it('deo računa ne pokreće rok, a poslednji deo ga pokreće', async () => {
      const { order, guest } = await waitingGuest();
      const pay = () =>
        pos(`${order.id}/split-pay`, {
          items: [{ orderItemId: order.items[0].id, quantity: 1 }],
          paymentMethod: PaymentMethod.CARD,
        });
      await pay();
      expect(await releaseOverdue()).toEqual([]);
      expect((await manage(guest.manageToken)).waitingForTable).toBe(true);
      await pay();
      await expectRestarted(guest);
    });

    it('naplata i provera u istom trenutku ne oduzimaju gostu sto', async () => {
      for (let round = 0; round < 5; round++) {
        const { order, guest } = await waitingGuest();
        await Promise.all([
          pos(`${order.id}/close`, { paymentMethod: PaymentMethod.CASH }),
          releaseOverdue(),
          releaseOverdue(),
        ]);
        expect((await saved(guest.id)).status).toBe('CONFIRMED');
        await prisma.tableOrder.deleteMany();
        await prisma.reservation.deleteMany();
      }
    });

    it('premeštanje posle početka daje nov rok, a pre početka ne', async () => {
      const move = (id: string, table: number) =>
        http()
          .patch(`/reservations/${id}/reassign-table`)
          .set(venue.staff.auth)
          .send({ tableId: venue.tables[table] })
          .expect(200);
      const started = await book(-14);
      await move(started.id, 1);
      await expectRestarted(started);
      const later = await book(30);
      await move(later.id, 1);
      expect((await saved(later.id)).arrivalDeadline).toBeNull();
    });
  });

  describe('QR na stolu', () => {
    const list = async (at = venue) =>
      (
        await http()
          .get('/restaurants/my/table-qr')
          .set(at.admin.auth)
          .expect(200)
      ).body as TableQrDto[];
    const checkIn = (token: string, code: string) =>
      http().post(`/table-qr/${token}/check-in`).send({ code });
    const enable = () =>
      prisma.restaurant.update({
        where: { id: venue.id },
        data: { qrCheckInEnabled: true },
      });

    it('gost potvrđuje dolazak, a kasa vidi da je to bilo preko QR-a', async () => {
      await enable();
      const [table] = await list();
      expect(
        (await http().get(`/table-qr/${table.qrToken}`).expect(200)).body,
      ).toEqual({
        restaurantName: 'prvi',
        restaurantSlug: 'prvi',
        zoneName: 'Sala',
        tableNumber: 1,
        enabled: true,
      });
      const { id, code } = await book(10);
      const events = await listen();
      const done = await checkIn(table.qrToken, code).expect(200);
      expect(done.body).toMatchObject({ tableNumber: 1, guestCount: 2 });
      expect(done.text).not.toContain('Ana');
      expect(await events()).toMatchObject([
        { status: 'OCCUPIED', reason: 'SEATED' },
      ]);
      const state = await http()
        .get('/pos/state')
        .set(venue.staff.auth)
        .expect(200);
      const { reservations } = state.body as {
        reservations: StaffReservationDto[];
      };
      expect(reservations).toHaveLength(1);
      expect(reservations[0]).toMatchObject({ id, checkInMethod: 'QR' });
      expect(minutesLeft(reservations[0].checkedInAt)).toBe(0);
      // Drugi dodir nije greška i ne menja vreme dolaska.
      await checkIn(table.qrToken, code).expect(200);
      expect(await events()).toHaveLength(1);
    });

    it('odbija isključen QR, pogrešan sto, prerano i prekasno', async () => {
      const [first, second] = await list();
      const { id, code } = await book(10);
      await checkIn(first.qrToken, code).expect(403);
      await enable();
      expect(
        messageOf(await checkIn(second.qrToken, code).expect(409)),
      ).toContain('za sto 1');
      const start = (startsIn: number) =>
        prisma.reservation.update({
          where: { id },
          data: { startTime: minutes(startsIn) },
        });
      await start(16);
      expect(
        messageOf(await checkIn(first.qrToken, code).expect(409)),
      ).toContain('Dolazak možeš da potvrdiš od');
      await start(-16);
      await releaseOverdue();
      expect(
        messageOf(await checkIn(first.qrToken, code).expect(409)),
      ).toContain('Javi se konobaru');
      expect((await saved(id)).status).toBe('NO_SHOW');
      await checkIn(first.qrToken, code === '4958' ? '4959' : '4958').expect(
        404,
      );
    });

    it('odbija dolazak dok prethodni gost ima račun', async () => {
      await enable();
      const [table] = await list();
      const order = await openBill();
      const guest = await book(120, { table: 1 });
      await prisma.reservation.update({
        where: { id: guest.id },
        data: { tableId: venue.tables[0], startTime: minutes(5) },
      });
      await checkIn(table.qrToken, guest.code).expect(409);
      await http()
        .post(`/pos/orders/${order.id}/close`)
        .set(venue.admin.auth)
        .send({ paymentMethod: PaymentMethod.CASH })
        .expect(200);
      await checkIn(table.qrToken, guest.code).expect(200);
    });

    it('kod iz drugog lokala ne važi', async () => {
      await enable();
      const theirs = await book(5, { at: other });
      const [table] = await list();
      await prisma.reservation.updateMany({ data: { code: '4958' } });
      await checkIn(table.qrToken, '4958').expect(404);
      expect((await saved(theirs.id)).status).toBe('CONFIRMED');
    });

    it('ograničava pokušaje za svaki sto posebno', async () => {
      await enable();
      const [first, second] = await list();
      const { code } = await book(5, { table: 1 });
      const wrong = code === '4958' ? '4959' : '4958';
      for (let i = 0; i < 10; i++) {
        await checkIn(first.qrToken, wrong).expect(404);
      }
      await checkIn(first.qrToken, wrong).expect(429);
      await checkIn(second.qrToken, code).expect(200);
    });

    it('nov QR kod poništava staru nalepnicu; samo admin svog lokala', async () => {
      const [table] = await list();
      expect(table.qrToken).toMatch(/^[0-9a-f]{32}$/);
      const regenerate = (auth: Auth) =>
        http()
          .post(`/restaurants/my/table-qr/${table.tableId}/regenerate`)
          .set(auth);
      await regenerate(venue.staff.auth).expect(403);
      await regenerate(other.admin.auth).expect(404);
      await http()
        .get('/restaurants/my/table-qr')
        .set(venue.staff.auth)
        .expect(403);
      const changed = await regenerate(venue.admin.auth).expect(200);
      const { qrToken } = changed.body as TableQrDto;
      expect(qrToken).not.toBe(table.qrToken);
      await http().get(`/table-qr/${table.qrToken}`).expect(404);
      await http().get(`/table-qr/${qrToken}`).expect(200);
      await http().get('/table-qr/kratak').expect(404);
      await prisma.restaurantTable.update({
        where: { id: table.tableId },
        data: { archivedAt: new Date() },
      });
      await http().get(`/table-qr/${qrToken}`).expect(404);
      expect(await list()).toHaveLength(2);
    });
  });
});
