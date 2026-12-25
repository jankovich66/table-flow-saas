import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type {
  LayoutFixtureInputDto,
  LayoutTableInputDto,
  LayoutZoneDto,
} from '../src/floor-layout/dto/floor-layout.dto';
import {
  FixtureType,
  ReservationStatus,
  TableShape,
  UserRole,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import type { RestaurantAvailabilityDto } from '../src/restaurants/dto/restaurant.dto';

const HOUR = 3_600_000;

describe('Raspored sale (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let restaurantId: string;
  let admin: { Authorization: string };
  let staff: { Authorization: string };
  let zone: LayoutZoneDto;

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
    const restaurant = await createRestaurant('moj');
    restaurantId = restaurant.id;
    admin = await createUser(UserRole.ADMIN, restaurantId);
    staff = await createUser(UserRole.STAFF, restaurantId);
    zone = await createZone('Sala');
    zone = await save([table(1, 50), table(2, 250)]);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const createRestaurant = (slug: string) =>
    prisma.restaurant.create({
      data: {
        name: slug,
        slug,
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '00:00',
        closingTime: '00:00',
      },
    });

  async function createUser(role: UserRole, ownRestaurantId: string) {
    const user = await prisma.user.create({
      data: {
        email: `${role}-${ownRestaurantId}@test.rs`,
        name: role,
        role,
        passwordHash: 'ne-koristi-se',
        restaurantId: ownRestaurantId,
      },
    });
    const token = app.get(JwtService, { strict: false }).sign({ sub: user.id });
    return { Authorization: `Bearer ${token}` };
  }

  async function createZone(name: string): Promise<LayoutZoneDto> {
    const response = await http()
      .post('/restaurants/my/zones')
      .set(admin)
      .send({ name })
      .expect(201);
    return response.body as LayoutZoneDto;
  }

  function table(
    tableNumber: number,
    x: number,
    overrides: Partial<LayoutTableInputDto> = {},
  ): LayoutTableInputDto {
    return {
      tableNumber,
      capacity: 4,
      shape: TableShape.ROUND,
      x,
      y: 50,
      width: 90,
      height: 90,
      rotation: 0,
      ...overrides,
    };
  }

  const put = (
    tables: LayoutTableInputDto[],
    {
      target = zone,
      deletedIds = [] as string[],
      fixtures = [] as LayoutFixtureInputDto[],
      auth = admin,
    } = {},
  ) =>
    http()
      .put(`/restaurants/my/zones/${target.id}/layout`)
      .set(auth)
      .send({ version: target.layoutVersion, tables, deletedIds, fixtures });

  async function save(
    tables: LayoutTableInputDto[],
    options: {
      target?: LayoutZoneDto;
      deletedIds?: string[];
      fixtures?: LayoutFixtureInputDto[];
    } = {},
  ): Promise<LayoutZoneDto> {
    const response = await put(tables, options).expect(200);
    return response.body as LayoutZoneDto;
  }

  const reserve = (
    tableId: string,
    status: ReservationStatus,
    startsInHours = 24,
    expiresAt: Date | null = null,
  ) =>
    prisma.reservation.create({
      data: {
        restaurantId,
        tableId,
        status,
        guestCount: 3,
        startTime: new Date(Date.now() + startsInHours * HOUR),
        endTime: new Date(Date.now() + (startsInHours + 2) * HOUR),
        expiresAt,
      },
    });

  async function publicPlan() {
    const response = await http()
      .get('/restaurants/moj/availability')
      .query({ dateTime: new Date(Date.now() + HOUR).toISOString() })
      .expect(200);
    return response.body as RestaurantAvailabilityDto;
  }

  it('u jednom zahtevu dodaje, menja i briše stolove', async () => {
    const [first, second] = zone.tables;
    const saved = await save(
      [
        { ...first, x: 400, y: 300 },
        table(3, 600, {
          shape: TableShape.RECTANGLE,
          width: 100,
          height: 60,
          rotation: 90,
        }),
      ],
      { deletedIds: [second.id] },
    );

    expect(saved.layoutVersion).toBe(zone.layoutVersion + 1);
    expect(saved.tables.map((t) => t.tableNumber)).toEqual([1, 3]);
    expect(saved.tables[0]).toMatchObject({ id: first.id, x: 400, y: 300 });

    const plan = await publicPlan();
    expect(plan.tables.map((t) => t.tableNumber)).toEqual([1, 3]);
  });

  it('odbija preklapanje i izlazak van platna bez ikakve izmene', async () => {
    const [first, second] = zone.tables;
    const overlap = await put([first, { ...second, x: 170 }]).expect(400);
    expect(overlap.body).toMatchObject({ tableNumbers: [1, 2] });
    await put([first, { ...second, x: 700 }]).expect(400);
    await put([first, { ...second, tableNumber: 1 }]).expect(400);
    await put([first, { ...second, width: 120 }]).expect(400);

    const current = await http()
      .get('/restaurants/my/layout')
      .set(admin)
      .expect(200);
    expect(current.body).toEqual([zone]);
  });

  it('ne briše sto sa aktivnom ili budućom rezervacijom', async () => {
    const [first, second] = zone.tables;
    const remove = () => put([first], { deletedIds: [second.id] });
    for (const status of [
      ReservationStatus.HELD,
      ReservationStatus.CONFIRMED,
      ReservationStatus.WALK_IN,
    ]) {
      const { id } = await reserve(
        second.id,
        status,
        status === 'WALK_IN' ? -1 : 24,
      );
      const response = await remove().expect(409);
      expect((response.body as { message: string }).message).toContain('2');
      await prisma.reservation.delete({ where: { id } });
    }
    await remove().expect(200);
  });

  it('briše sto sa istorijom, čuva rezervacije i oslobađa broj', async () => {
    const [first, second] = zone.tables;
    const past = await reserve(second.id, ReservationStatus.CONFIRMED, -5);
    await reserve(second.id, ReservationStatus.CANCELLED);
    await reserve(
      second.id,
      ReservationStatus.HELD,
      48,
      new Date(Date.now() - 1000),
    );

    zone = await save([first], { deletedIds: [second.id] });
    expect(
      await prisma.reservation.findUnique({ where: { id: past.id } }),
    ).toMatchObject({ tableId: second.id });
    await http()
      .post('/reservations/hold')
      .send({
        restaurantId,
        tableId: second.id,
        startTime: new Date(Date.now() + HOUR).toISOString(),
        guestCount: 2,
      })
      .expect(404);

    await save([first, table(2, 250)]);
  });

  it('istovremeni hold i brisanje ne ostavljaju rezervaciju na obrisanom stolu', async () => {
    const [first, second] = zone.tables;
    const [removal, hold] = await Promise.all([
      put([first], { deletedIds: [second.id] }),
      http()
        .post('/reservations/hold')
        .send({
          restaurantId,
          tableId: second.id,
          startTime: new Date(Date.now() + HOUR).toISOString(),
          guestCount: 2,
        }),
    ]);
    expect([
      [200, 404],
      [409, 201],
    ]).toContainEqual([removal.status, hold.status]);
  });

  it('kapacitet ne može ispod broja gostiju u budućoj rezervaciji', async () => {
    const [first, second] = zone.tables;
    await reserve(first.id, ReservationStatus.CONFIRMED);
    await put([{ ...first, capacity: 2 }, second]).expect(409);
    await put([{ ...first, capacity: 3 }, second]).expect(200);
  });

  it('dozvoljava zamenu brojeva, ali ne i broj iz druge zone', async () => {
    const [first, second] = zone.tables;
    zone = await save([
      { ...first, tableNumber: 2 },
      { ...second, tableNumber: 1 },
    ]);
    expect(zone.tables.map((t) => t.id)).toEqual([second.id, first.id]);

    const garden = await createZone('Bašta');
    await put([table(1, 50)], { target: garden }).expect(409);
    await put([table(3, 50)], { target: garden }).expect(200);
  });

  it('čuva, menja i briše elemente zajedno sa stolovima', async () => {
    const bar: LayoutFixtureInputDto = {
      type: FixtureType.BAR,
      label: ' Šank ',
      x: 400,
      y: 300,
      width: 200,
      height: 40,
      rotation: 0,
    };
    // Uspravan zid uz levu ivicu: ugao pre rotacije je van platna.
    const wall = {
      ...bar,
      type: FixtureType.WALL,
      label: '',
      x: -90,
      y: 295,
      height: 10,
      rotation: 90,
    };
    zone = await save(zone.tables, { fixtures: [bar, wall] });
    const saved = zone.fixtures.find((f) => f.type === 'BAR');
    expect(saved).toMatchObject({ label: 'Šank', x: 400 });
    expect(zone.fixtures).toHaveLength(2);
    expect((await publicPlan()).fixtures).toHaveLength(2);

    zone = await save(zone.tables, {
      fixtures: [{ ...bar, id: saved?.id, x: 500 }],
    });
    expect(zone.fixtures).toEqual([{ ...saved, x: 500 }]);
  });

  it('svaki tip elementa ostaje sačuvan u svakoj rotaciji', async () => {
    const types = Object.values(FixtureType);
    for (const rotation of [0, 45, 90]) {
      // Decimale nastaju kada se ručicom razvuče rotiran element.
      const sent = types.map((type, i) => ({
        type,
        label: type,
        x: 200.858 + i * 130,
        y: 300.5,
        width: 100,
        height: 20,
        rotation,
      }));
      const saved = await save(zone.tables, { fixtures: sent });
      const stored = await prisma.floorFixture.findMany({
        where: { zoneId: zone.id },
      });
      expect(stored).toHaveLength(types.length);

      // Isto što editor dobija posle osvežavanja stranice.
      const response = await http()
        .get('/restaurants/my/layout')
        .set(admin)
        .expect(200);
      const reloaded = (response.body as LayoutZoneDto[]).find(
        ({ id }) => id === zone.id,
      );
      expect(reloaded).toEqual(saved);
      for (const fixture of sent) {
        expect(reloaded?.fixtures).toContainEqual(
          expect.objectContaining(fixture),
        );
      }
      zone = saved;
    }
  });

  it('nepoznato polje je greška, a ne prećutno odbačen podatak', async () => {
    const response = await http()
      .put(`/restaurants/my/zones/${zone.id}/layout`)
      .set(admin)
      .send({
        version: zone.layoutVersion,
        tables: zone.tables,
        deletedIds: [],
        fixtures: [],
        elementi: [],
      })
      .expect(400);
    expect(JSON.stringify(response.body)).toContain('elementi');
  });

  it('odbija sto na elementu, element van platna i tuđ element', async () => {
    const fixture = (x: number, id?: string): LayoutFixtureInputDto => ({
      id,
      type: FixtureType.WALL,
      label: '',
      x,
      y: 50,
      width: 20,
      height: 90,
      rotation: 0,
    });
    // Sto 1 zauzima x od 50 do 140; stolice smeju da priđu zidu.
    const onTable = await put(zone.tables, { fixtures: [fixture(130)] });
    expect(onTable.status).toBe(400);
    expect(onTable.body).toMatchObject({ tableNumbers: [1] });
    await put(zone.tables, { fixtures: [fixture(790)] }).expect(400);

    const garden = await createZone('Bašta');
    const other = await save([], { target: garden, fixtures: [fixture(140)] });
    await put(zone.tables, {
      fixtures: [fixture(140, other.fixtures[0].id)],
    }).expect(409);
    await put(zone.tables, { fixtures: [fixture(140)] }).expect(200);
  });

  it('zastarela verzija ne gazi tuđe izmene', async () => {
    const [first, second] = zone.tables;
    await save([{ ...first, y: 300 }, second]);
    await put([first, { ...second, y: 300 }]).expect(409);
  });

  it('zona se briše samo kada je prazna', async () => {
    const remove = (id: string) =>
      http().delete(`/restaurants/my/zones/${id}`).set(admin);
    await remove(zone.id).expect(409);

    const empty = await createZone('Terasa');
    await http()
      .post('/restaurants/my/zones')
      .set(admin)
      .send({ name: ' terasa ' })
      .expect(409);
    await remove(empty.id).expect(204);
    await remove(empty.id).expect(404);
    await createZone('Terasa');
  });

  it('pristup ima samo ADMIN tog restorana', async () => {
    await http().get('/restaurants/my/layout').expect(401);
    await http().get('/restaurants/my/layout').set(staff).expect(403);
    await put(zone.tables, { auth: staff }).expect(403);

    const other = await createRestaurant('tudji');
    const otherAdmin = await createUser(UserRole.ADMIN, other.id);
    await put(zone.tables, { auth: otherAdmin }).expect(404);
    await http()
      .delete(`/restaurants/my/zones/${zone.id}`)
      .set(otherAdmin)
      .expect(404);
  });

  it('javlja sobi restorana da je raspored promenjen', async () => {
    const { port } = app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
    });
    try {
      await socket
        .timeout(3000)
        .emitWithAck('joinRestaurant', { restaurantId });
      const event = new Promise((resolve) =>
        socket.once('floorLayoutUpdated', resolve),
      );
      await save(zone.tables);
      expect(await event).toEqual({ restaurantId, zoneId: zone.id });
    } finally {
      socket.disconnect();
    }
  });
});
