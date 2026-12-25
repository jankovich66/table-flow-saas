import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { LoginResponseDto } from '../src/auth/dto/auth.dto';
import type { LayoutZoneDto } from '../src/floor-layout/dto/floor-layout.dto';
import { PrismaService } from '../src/prisma/prisma.service';
import type { RestaurantDto } from '../src/restaurants/dto/restaurant.dto';
import type { StaffMemberDto } from '../src/staff/dto/staff-member.dto';

const PASSWORD = 'Test-lozinka-1';
const RESTAURANT = {
  name: 'Код Ђоке',
  city: 'Novi Sad',
  address: 'Dunavska 1',
  openingTime: '09:00',
  closingTime: '01:00',
};

describe('Registracija i tim (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;

  beforeEach(async () => {
    // Nova aplikacija po testu, da brojač pokušaja krene od nule.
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
  });

  afterEach(() => app.close());

  const http = () => request(app.getHttpServer());
  const register = (email: string, restaurant: Record<string, unknown> = {}) =>
    http()
      .post('/auth/register-restaurant')
      .send({
        owner: { name: 'Vlasnik', email, password: PASSWORD },
        restaurant: { ...RESTAURANT, ...restaurant },
      });
  const login = (email: string, password = PASSWORD) =>
    http().post('/auth/login').send({ email, password });
  const bearer = (response: { body: unknown }) => ({
    Authorization: `Bearer ${(response.body as LoginResponseDto).accessToken}`,
  });

  async function publicSlugs(): Promise<string[]> {
    const response = await http().get('/restaurants').expect(200);
    return (response.body as RestaurantDto[]).map(({ slug }) => slug);
  }

  it('vlasnik odmah ulazi u svoju praznu salu', async () => {
    const created = await register(' Vlasnik@Test.rs ', {
      description: '  ',
      imageUrl: '',
    }).expect(201);
    expect((created.body as LoginResponseDto).user).toMatchObject({
      email: 'vlasnik@test.rs',
      role: 'ADMIN',
      restaurant: { name: 'Код Ђоке', slug: 'kod-djoke' },
    });
    expect(JSON.stringify(created.body)).not.toContain('passwordHash');
    await login('vlasnik@test.rs').expect(200);

    const auth = bearer(created);
    const layout = await http()
      .get('/restaurants/my/layout')
      .set(auth)
      .expect(200);
    const [zone] = layout.body as LayoutZoneDto[];
    expect(zone).toMatchObject({ name: 'Glavna sala', tables: [] });

    // Gosti ga vide tek kada ima sto.
    expect(await publicSlugs()).toEqual([]);
    await http()
      .put(`/restaurants/my/zones/${zone.id}/layout`)
      .set(auth)
      .send({
        version: zone.layoutVersion,
        tables: [
          {
            tableNumber: 1,
            capacity: 4,
            shape: 'ROUND',
            x: 50,
            y: 50,
            width: 90,
            height: 90,
            rotation: 0,
          },
        ],
        deletedIds: [],
        fixtures: [],
      })
      .expect(200);
    expect(await publicSlugs()).toEqual(['kod-djoke']);
  });

  it('isto ime dobija drugu adresu, isti email je odbijen', async () => {
    const [a, b] = await Promise.all([
      register('a@test.rs'),
      register('b@test.rs'),
    ]);
    const slugs = [a, b].map(
      (r) => (r.body as LoginResponseDto).user.restaurant.slug,
    );
    expect(slugs.sort()).toEqual(['kod-djoke', 'kod-djoke-2']);

    await register('A@test.rs').expect(409);
    expect(await prisma.restaurant.count()).toBe(2);
  });

  it('odbija neispravne podatke i ne ostavlja ništa u bazi', async () => {
    await register('nije-email').expect(400);
    await register('a@test.rs', { openingTime: '25:00' }).expect(400);
    await register('a@test.rs', { imageUrl: 'javascript:alert(1)' }).expect(
      400,
    );
    await http().post('/auth/register-restaurant').send({}).expect(400);
    expect(await prisma.restaurant.count()).toBe(0);
    expect(await prisma.user.count()).toBe(0);
  });

  it('čuva trajanje i poslednji prijem, a odbija neupotrebljive', async () => {
    const settings = {
      lastSeatingTime: '00:15',
      defaultReservationDurationMinutes: 90,
    };
    await register('a@test.rs', settings).expect(201);
    await register('b@test.rs', { lastSeatingTime: '' }).expect(201);
    const saved = await prisma.restaurant.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(saved[0]).toMatchObject(settings);
    expect(saved[1]).toMatchObject({
      lastSeatingTime: null,
      defaultReservationDurationMinutes: 120,
    });

    await register('c@test.rs', { lastSeatingTime: '02:00' }).expect(400);
    await register('c@test.rs', {
      openingTime: '18:00',
      closingTime: '19:00',
    }).expect(400);
  });

  it('ograničava broj registracija', async () => {
    for (let i = 0; i < 5; i++) {
      await register('nije-email');
    }
    await register('a@test.rs').expect(429);
  });

  describe('tim', () => {
    let admin: { Authorization: string };
    let adminId: string;

    beforeEach(async () => {
      const created = await register('vlasnik@test.rs');
      admin = bearer(created);
      adminId = (created.body as LoginResponseDto).user.id;
    });

    const add = (email = 'konobar@test.rs') =>
      http()
        .post('/restaurants/my/staff')
        .set(admin)
        .send({ name: 'Konobar', email, password: PASSWORD });
    const setActive = (id: string, active: boolean, headers = admin) =>
      http().patch(`/restaurants/my/staff/${id}`).set(headers).send({ active });
    const remove = (id: string, headers = admin) =>
      http().delete(`/restaurants/my/staff/${id}`).set(headers);

    it('dodaje, deaktivira, vraća i briše konobara', async () => {
      const created = await add().expect(201);
      const { id, role } = created.body as StaffMemberDto;
      expect(role).toBe('STAFF');
      expect(created.body).not.toHaveProperty('passwordHash');
      await add().expect(409);

      const session = bearer(await login('konobar@test.rs').expect(200));
      const me = () => http().get('/auth/me').set(session);
      await me().expect(200);

      await setActive(id, false).expect(200);
      await me().expect(401);
      await login('konobar@test.rs').expect(403);
      await login('konobar@test.rs', 'pogresna').expect(401);

      await setActive(id, true).expect(200);
      await me().expect(200);

      await remove(id).expect(204);
      await me().expect(401);
      const team = await http()
        .get('/restaurants/my/staff')
        .set(admin)
        .expect(200);
      expect((team.body as StaffMemberDto[]).map((m) => m.role)).toEqual([
        'ADMIN',
      ]);
    });

    it('admin ne može da ukine sebe ni tuđe radnike', async () => {
      const { id } = (await add()).body as StaffMemberDto;
      await setActive(adminId, false).expect(404);
      await remove(adminId).expect(404);

      const other = bearer(await register('drugi@test.rs'));
      await setActive(id, false, other).expect(404);
      await remove(id, other).expect(404);
    });

    it('konobar nema pristup upravljanju timom', async () => {
      await add();
      const staff = bearer(await login('konobar@test.rs'));
      await http().get('/restaurants/my/staff').set(staff).expect(403);
      await http().get('/restaurants/my/staff').expect(401);
    });
  });
});
