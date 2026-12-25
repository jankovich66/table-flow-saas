import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupSwagger } from '../src/swagger';

const ENV = { ...process.env };

describe('Produkcijska podešavanja (e2e)', () => {
  let app: INestApplication<Server> | undefined;

  async function start(env: NodeJS.ProcessEnv = {}) {
    Object.assign(process.env, env);
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<INestApplication<Server>>();
    configureApp(app);
    setupSwagger(app);
    await app.init();
    return app;
  }

  afterEach(async () => {
    await app?.close();
    process.env = { ...ENV };
  });

  it('GET /health prati stanje baze i ne otkriva detalje', async () => {
    const running = await start();
    const http = () => request(running.getHttpServer());
    await http().get('/health').expect(200, { status: 'ok', database: 'up' });

    const query = jest
      .spyOn(running.get(PrismaService), '$queryRaw')
      .mockRejectedValue(new Error('tajna-adresa-baze'));
    const down = await http().get('/health').expect(503);
    expect(down.body).toEqual({ status: 'error', database: 'down' });
    query.mockRestore();
    await http().get('/health').expect(200);
  });

  it('dozvoljava svaki navedeni domen, i nijedan drugi', async () => {
    const running = await start({
      CORS_ORIGIN: 'http://localhost:4200,https://table-flow.vercel.app/',
    });
    const allowed = async (origin: string) => {
      const { headers } = await request(running.getHttpServer())
        .get('/health')
        .set('Origin', origin);
      return headers['access-control-allow-origin'] === origin;
    };
    expect(await allowed('http://localhost:4200')).toBe(true);
    expect(await allowed('https://table-flow.vercel.app')).toBe(true);
    expect(await allowed('https://drugi.vercel.app')).toBe(false);
  });

  /** Statusi 11 prijava, svaka sa druge adrese klijenta; limit je 10. */
  async function loginStatuses(running: INestApplication<Server>) {
    const statuses: number[] = [];
    for (let i = 1; i <= 11; i++) {
      const { status } = await request(running.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', `203.0.113.${i}`)
        .send({ email: 'nema@test.rs', password: 'pogresna' });
      statuses.push(status);
    }
    return statuses;
  }

  it('iza proxy-ja svaki korisnik ima svoj limit prijava', async () => {
    const running = await start({ TRUST_PROXY: '1' });
    expect(await loginStatuses(running)).not.toContain(429);
  });

  it('bez proxy-ja se limit ne zaobilazi lažnim zaglavljem', async () => {
    const running = await start({ TRUST_PROXY: '' });
    expect((await loginStatuses(running)).at(-1)).toBe(429);
  });

  it('Swagger je u produkciji isključen dok se ne uključi', async () => {
    const status = async (env: NodeJS.ProcessEnv) => {
      const running = await start(env);
      const response = await request(running.getHttpServer()).get('/api/docs');
      await running.close();
      app = undefined;
      return response.status;
    };
    expect(await status({ NODE_ENV: 'production' })).toBe(404);
    expect(await status({ SWAGGER_ENABLED: 'true' })).toBe(200);
    expect(await status({ NODE_ENV: 'test', SWAGGER_ENABLED: '' })).toBe(200);
  });
});
