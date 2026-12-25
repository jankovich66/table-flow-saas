import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { hash } from 'bcrypt';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { LoginResponseDto } from '../src/auth/dto/auth.dto';
import {
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import type { StaffReservationDto } from '../src/reservations/dto/staff-reservation.dto';

const PASSWORD = 'Test-lozinka-1';

describe('Prijava i zaštita ruta (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let own: { restaurantId: string; tableId: string };
  let other: { restaurantId: string; tableId: string };

  beforeEach(async () => {
    // Nova aplikacija po testu, da brojač pokušaja prijave krene od nule.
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
    await prisma.$executeRaw`TRUNCATE "Restaurant", "User" CASCADE`;

    own = await createRestaurant('moj');
    other = await createRestaurant('tudji');
    const passwordHash = await hash(PASSWORD, 4);
    await prisma.user.createMany({
      data: [
        {
          email: 'staff@test.rs',
          name: 'Osoblje',
          role: UserRole.STAFF,
          restaurantId: own.restaurantId,
          passwordHash,
        },
        {
          email: 'admin@test.rs',
          name: 'Admin',
          role: UserRole.ADMIN,
          restaurantId: own.restaurantId,
          passwordHash,
        },
        {
          email: 'gost@test.rs',
          name: 'Gost',
          role: UserRole.GUEST,
          passwordHash,
        },
      ],
    });
  });

  afterEach(async () => {
    await app.close();
  });

  async function createRestaurant(slug: string) {
    const restaurant = await prisma.restaurant.create({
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
    const table = await prisma.restaurantTable.create({
      data: {
        tableNumber: 7,
        capacity: 4,
        shape: TableShape.ROUND,
        x: 0,
        y: 0,
        width: 90,
        height: 90,
        zoneId: restaurant.zones[0].id,
        restaurantId: restaurant.id,
      },
    });
    return { restaurantId: restaurant.id, tableId: table.id };
  }

  const http = () => request(app.getHttpServer());
  const login = (email: string, password = PASSWORD) =>
    http().post('/auth/login').send({ email, password });

  async function authHeader(email = 'staff@test.rs') {
    const response = await login(email).expect(200);
    const { accessToken } = response.body as LoginResponseDto;
    return { Authorization: `Bearer ${accessToken}` };
  }

  const walkIn = (
    place: { restaurantId: string; tableId: string },
    auth: Record<string, string> = {},
  ) =>
    http()
      .post('/reservations/walk-in')
      .set(auth)
      .send({ ...place, guestCount: 2 });

  it('prijavljuje osoblje i ne vraća heš lozinke', async () => {
    const response = await login(' STAFF@test.rs ').expect(200);
    const body = response.body as LoginResponseDto;
    expect(body.user).toMatchObject({
      name: 'Osoblje',
      role: 'STAFF',
      restaurant: { id: own.restaurantId, slug: 'moj' },
    });
    expect(JSON.stringify(body)).not.toContain('passwordHash');

    const me = await http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect(me.body).toEqual(body.user);
  });

  it('ista poruka za pogrešnu lozinku i nepostojeći email', async () => {
    const wrong = await login('staff@test.rs', 'pogresna').expect(401);
    const unknown = await login('nema@test.rs').expect(401);
    expect(wrong.body).toEqual(unknown.body);
    await login('gost@test.rs').expect(403);
  });

  it('ograničava broj pokušaja prijave', async () => {
    for (let i = 0; i < 10; i++) {
      await login('staff@test.rs', 'pogresna').expect(401);
    }
    await login('staff@test.rs').expect(429);
  });

  it('bez ispravne prijave vraća 401', async () => {
    const id = own.tableId;
    await walkIn(own).expect(401);
    await walkIn(own, { Authorization: 'Bearer nije-token' }).expect(401);
    await http().get('/reservations?date=2027-01-15').expect(401);
    await http()
      .patch(`/reservations/${id}/status`)
      .send({ status: 'COMPLETED' })
      .expect(401);

    const forged = new JwtService({ secret: 'drugi-kljuc' }).sign({ sub: id });
    await walkIn(own, { Authorization: `Bearer ${forged}` }).expect(401);
  });

  it('uklonjen radnik odmah gubi pristup', async () => {
    const auth = await authHeader();
    await prisma.user.update({
      where: { email: 'staff@test.rs' },
      data: { restaurantId: null },
    });
    await walkIn(own, auth).expect(401);
  });

  it.each(['staff@test.rs', 'admin@test.rs'])(
    '%s radi samo sa svojim restoranom',
    async (email) => {
      const auth = await authHeader(email);
      await walkIn(own, auth).expect(201);
      await walkIn(other, auth).expect(403);

      const foreign = await prisma.reservation.create({
        data: {
          ...other,
          startTime: new Date('2027-01-15T18:00:00Z'),
          endTime: new Date('2027-01-15T20:00:00Z'),
          guestCount: 2,
          status: ReservationStatus.CONFIRMED,
        },
      });
      await http()
        .patch(`/reservations/${foreign.id}/status`)
        .set(auth)
        .send({ status: 'CANCELLED' })
        .expect(403);
    },
  );

  it('lista obuhvata ceo lokalni dan i samo svoj restoran', async () => {
    const create = (
      place: typeof own,
      guestName: string,
      start: string,
      end: string,
    ) =>
      prisma.reservation.create({
        data: {
          ...place,
          guestName,
          startTime: new Date(start),
          endTime: new Date(end),
          guestCount: 2,
          status: ReservationStatus.CONFIRMED,
        },
      });
    // Beogradski 15. januar traje od 14. u 23:00 do 15. u 23:00 UTC.
    await create(own, 'juče', '2027-01-14T20:00:00Z', '2027-01-14T22:00:00Z');
    await create(own, 'ponoć', '2027-01-14T22:30:00Z', '2027-01-15T00:30:00Z');
    await create(own, 'veče', '2027-01-15T19:00:00Z', '2027-01-15T21:00:00Z');
    await create(own, 'sutra', '2027-01-15T23:00:00Z', '2027-01-16T01:00:00Z');
    await create(other, 'tuđa', '2027-01-15T19:00:00Z', '2027-01-15T21:00:00Z');

    const auth = await authHeader();
    const response = await http()
      .get('/reservations')
      .query({ date: '2027-01-15' })
      .set(auth)
      .expect(200);
    const list = response.body as StaffReservationDto[];
    expect(list.map((r) => r.guestName)).toEqual(['ponoć', 'veče']);
    expect(list[0].tableNumber).toBe(7);

    await http().get('/reservations?date=15.1.2027').set(auth).expect(400);
  });
});
