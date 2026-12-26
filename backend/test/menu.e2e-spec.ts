import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { addMissingMenus, MENUS } from '../prisma/menu-data';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UserRole } from '../src/generated/prisma/enums';
import type { MenuCategoryDto, MenuItemDto } from '../src/menu/dto/menu.dto';
import { PrismaService } from '../src/prisma/prisma.service';

type Auth = { Authorization: string };

interface Venue {
  id: string;
  admin: Auth;
  staff: Auth;
}

describe('Cenovnik (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let venue: Venue;
  let other: Venue;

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
    venue = await createVenue('kafeterija-trg');
    other = await createVenue('drugi');
  });

  afterAll(() => app.close());

  async function createVenue(slug: string): Promise<Venue> {
    const { id } = await prisma.restaurant.create({
      data: {
        name: slug,
        slug,
        address: 'Ulica 1',
        city: 'Niš',
        openingTime: '08:00',
        closingTime: '23:00',
      },
    });
    const login = async (role: UserRole): Promise<Auth> => {
      const user = await prisma.user.create({
        data: {
          email: `${role}-${slug}@test.rs`,
          name: 'Radnik',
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
    return {
      id,
      admin: await login(UserRole.ADMIN),
      staff: await login(UserRole.STAFF),
    };
  }

  type Method = 'post' | 'patch' | 'put' | 'delete';
  const send = (
    method: Method,
    path: string,
    body: object = {},
    auth: Auth = venue.admin,
  ) =>
    request(app.getHttpServer())
      [method](`/menu/my/${path}`)
      .set(auth)
      .send(body);

  async function menu(auth: Auth = venue.admin): Promise<MenuCategoryDto[]> {
    const response = await request(app.getHttpServer())
      .get('/menu/my')
      .set(auth)
      .expect(200);
    return response.body as MenuCategoryDto[];
  }

  async function addCategory(name: string, auth?: Auth) {
    const response = await send('post', 'categories', { name }, auth);
    expect(response.status).toBe(201);
    return response.body as MenuCategoryDto;
  }

  async function addItem(categoryId: string, data: object = {}, auth?: Auth) {
    const response = await send(
      'post',
      'items',
      { categoryId, name: 'Espreso', priceRsd: 180, ...data },
      auth,
    );
    expect(response.status).toBe(201);
    return response.body as MenuItemDto;
  }

  const messageOf = (response: { body: unknown }) =>
    (response.body as { message: unknown }).message;

  it('konobar čita, a menja samo administrator', async () => {
    const category = await addCategory('Kafe');
    const item = await addItem(category.id);
    expect(await menu(venue.staff)).toEqual([{ ...category, items: [item] }]);

    const calls: [Method, string][] = [
      ['post', 'categories'],
      ['put', 'categories/order'],
      ['patch', `categories/${category.id}`],
      ['delete', `categories/${category.id}`],
      ['post', 'items'],
      ['patch', `items/${item.id}`],
      ['delete', `items/${item.id}`],
    ];
    for (const [method, path] of calls) {
      await send(method, path, {}, venue.staff).expect(403);
      await request(app.getHttpServer())
        [method](`/menu/my/${path}`)
        .expect(401);
    }
    await request(app.getHttpServer()).get('/menu/my').expect(401);
  });

  it('tuđi cenovnik se ne vidi i ne menja', async () => {
    const mine = await addCategory('Moja');
    const myItem = await addItem(mine.id);
    const theirs = await addCategory('Tuđa', other.admin);
    const theirItem = await addItem(theirs.id, {}, other.admin);

    const attempts: [Method, string, object?][] = [
      ['patch', `categories/${theirs.id}`, { name: 'X' }],
      ['delete', `categories/${theirs.id}`],
      ['patch', `items/${theirItem.id}`, { priceRsd: 1 }],
      ['delete', `items/${theirItem.id}`],
      ['post', 'items', { categoryId: theirs.id, name: 'X', priceRsd: 1 }],
      ['patch', `items/${myItem.id}`, { categoryId: theirs.id }],
    ];
    for (const [method, path, body] of attempts) {
      await send(method, path, body).expect(404);
    }
    await send('put', 'categories/order', {
      ids: [mine.id, theirs.id],
    }).expect(409);
    expect(await menu(other.admin)).toEqual([
      { ...theirs, items: [theirItem] },
    ]);
    // I sama baza odbija artikal u kategoriji drugog lokala.
    await expect(
      prisma.menuItem.update({
        where: { id: myItem.id },
        data: { categoryId: theirs.id },
      }),
    ).rejects.toThrow();
  });

  it('nove kategorije idu na kraj, a redosled se menja odjednom', async () => {
    const [a, b, c] = [
      await addCategory('Piva'),
      await addCategory('Kafe'),
      await addCategory('Hrana'),
    ];
    const names = async () => (await menu()).map(({ name }) => name);
    expect(await names()).toEqual(['Piva', 'Kafe', 'Hrana']);

    await send('put', 'categories/order', {
      ids: [c.id, a.id, b.id],
    }).expect(204);
    expect(await names()).toEqual(['Hrana', 'Piva', 'Kafe']);

    await send('put', 'categories/order', { ids: [a.id, b.id] }).expect(409);
    await send('put', 'categories/order', {
      ids: [a.id, a.id, b.id],
    }).expect(400);
    expect(await names()).toEqual(['Hrana', 'Piva', 'Kafe']);

    await addCategory('Kolači');
    expect((await names()).at(-1)).toBe('Kolači');
  });

  it('artikli su poređani po nazivu', async () => {
    const { id } = await addCategory('Kafe');
    for (const name of ['Zeleni čaj', 'Moka', 'Čaj od nane', 'Espreso']) {
      await addItem(id, { name });
    }
    const [{ items }] = await menu();
    expect(items.map(({ name }) => name)).toEqual([
      'Čaj od nane',
      'Espreso',
      'Moka',
      'Zeleni čaj',
    ]);
  });

  it('naziv kategorije je jedinstven samo među aktivnim', async () => {
    const kafe = await addCategory('Kafe');
    const piva = await addCategory('Piva');
    await send('post', 'categories', { name: ' Kafe ' }).expect(409);
    await send('patch', `categories/${piva.id}`, { name: 'Kafe' }).expect(409);
    await send('post', 'categories', { name: '  ' }).expect(400);

    const renamed = await send('patch', `categories/${piva.id}`, {
      name: 'Točena piva',
    }).expect(200);
    expect(renamed.body).toMatchObject({ id: piva.id, name: 'Točena piva' });

    await send('delete', `categories/${kafe.id}`).expect(204);
    await addCategory('Kafe');
  });

  it('kategorija sa artiklima se ne briše, a obrisano ostaje u bazi', async () => {
    const category = await addCategory('Kafe');
    const item = await addItem(category.id, { sku: 'K1' });

    const refused = await send('delete', `categories/${category.id}`).expect(
      409,
    );
    expect(messageOf(refused)).toContain('ima artikle');

    await send('delete', `items/${item.id}`).expect(204);
    await send('delete', `items/${item.id}`).expect(404);
    await send('patch', `items/${item.id}`, { priceRsd: 1 }).expect(404);
    await send('delete', `categories/${category.id}`).expect(204);
    await send('post', 'items', {
      categoryId: category.id,
      name: 'X',
      priceRsd: 1,
    }).expect(404);
    expect(await menu()).toEqual([]);

    const kept = await prisma.menuItem.findUniqueOrThrow({
      where: { id: item.id },
      include: { category: true },
    });
    expect(kept).toMatchObject({
      priceRsd: 180,
      category: { name: 'Kafe', active: false },
    });
  });

  it('arhiviranje i dodavanje u isti čas ne ostavljaju skriven artikal', async () => {
    for (let round = 0; round < 5; round++) {
      const { id } = await addCategory(`Kategorija ${round}`);
      const [removed, added] = await Promise.all([
        send('delete', `categories/${id}`),
        send('post', 'items', { categoryId: id, name: 'X', priceRsd: 1 }),
      ]);
      expect([
        [204, 404],
        [409, 201],
      ]).toContainEqual([removed.status, added.status]);
    }
  });

  it('proverava cenu', async () => {
    const { id } = await addCategory('Kafe');
    for (const priceRsd of [-1, 99.5, '180', null, 10_000_001]) {
      await send('post', 'items', {
        categoryId: id,
        name: 'X',
        priceRsd,
      }).expect(400);
    }
    const item = await addItem(id, { priceRsd: 0 });
    await send('patch', `items/${item.id}`, { priceRsd: -5 }).expect(400);
    await send('patch', `items/${item.id}`, { priceRsd: null }).expect(400);
    await expect(
      prisma.menuItem.update({
        where: { id: item.id },
        data: { priceRsd: -5 },
      }),
    ).rejects.toThrow();
  });

  it('proverava zalihe i kada se menja samo jedno polje', async () => {
    const { id } = await addCategory('Kafe');
    const item = await addItem(id);
    const patch = (data: object) => send('patch', `items/${item.id}`, data);

    await patch({ trackStock: true }).expect(400);
    await patch({ trackStock: true, stockQuantity: -1 }).expect(400);
    await patch({ trackStock: true, stockQuantity: 5 }).expect(200);
    await patch({ stockQuantity: null }).expect(400);
    await patch({ stockQuantity: 0 }).expect(200);

    const off = await patch({ trackStock: false }).expect(200);
    expect(off.body).toMatchObject({ trackStock: false, stockQuantity: 0 });
    await patch({ trackStock: true }).expect(200);
    await send('post', 'items', {
      categoryId: id,
      name: 'X',
      priceRsd: 1,
      trackStock: true,
    }).expect(400);
    await expect(
      prisma.menuItem.update({
        where: { id: item.id },
        data: { stockQuantity: null },
      }),
    ).rejects.toThrow();
  });

  it('menja samo poslata polja i premešta artikal', async () => {
    const kafe = await addCategory('Kafe');
    const piva = await addCategory('Piva');
    const item = await addItem(kafe.id, { sku: 'A1' });

    const hidden = await send('patch', `items/${item.id}`, {
      isAvailable: false,
    }).expect(200);
    expect(hidden.body).toEqual({ ...item, isAvailable: false });

    const moved = await send('patch', `items/${item.id}`, {
      categoryId: piva.id,
      sku: ' ',
    }).expect(200);
    expect(moved.body).toMatchObject({ categoryId: piva.id, sku: null });
    expect((await menu()).map(({ items }) => items.length)).toEqual([0, 1]);
  });

  it('šifra je jedinstvena u lokalu, a slobodna u drugom', async () => {
    const { id } = await addCategory('Kafe');
    const theirs = await addCategory('Kafe', other.admin);
    const first = await addItem(id, { sku: 'A1' });
    const second = await addItem(id);
    await addItem(id);
    await addItem(theirs.id, { sku: 'A1' }, other.admin);

    const taken = await send('patch', `items/${second.id}`, {
      sku: 'A1',
    }).expect(409);
    expect(messageOf(taken)).toContain('šifrom');
    await send('delete', `items/${first.id}`).expect(204);
    await send('patch', `items/${second.id}`, { sku: 'A1' }).expect(200);
  });

  it('lokal sa cenovnikom može da se obriše iz baze', async () => {
    await addItem((await addCategory('Kafe')).id);
    await prisma.restaurant.delete({ where: { id: venue.id } });
    expect(await prisma.menuItem.count()).toBe(0);
  });

  describe('seed cenovnika', () => {
    const seed = (only?: string) =>
      prisma.$transaction((tx) => addMissingMenus(tx, only));

    it('dopunjava samo test lokal bez kategorija, i samo jednom', async () => {
      const before = await prisma.restaurant.findMany({
        orderBy: { id: 'asc' },
      });
      expect(await seed()).toEqual(['kafeterija-trg']);
      expect((await menu()).map(({ name }) => name)).toEqual(
        Object.keys(MENUS['kafeterija-trg']),
      );
      expect(await menu(other.admin)).toEqual([]);

      const first = await menu();
      expect(await seed()).toEqual([]);
      expect(await menu()).toEqual(first);
      expect(
        await prisma.restaurant.findMany({ orderBy: { id: 'asc' } }),
      ).toEqual(before);
    });

    it('ne vraća cenovnik koji je vlasnik obrisao', async () => {
      const { id } = await addCategory('Moja');
      await send('delete', `categories/${id}`).expect(204);
      expect(await seed()).toEqual([]);
      expect(await menu()).toEqual([]);
    });

    it('odbija nepoznat lokal', async () => {
      await expect(seed('drugi')).rejects.toThrow('drugi');
    });
  });
});
