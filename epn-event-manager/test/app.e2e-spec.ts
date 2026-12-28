import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';
import { AppModule } from '../src/app.module';

describe('Event Manager (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    const tempDir = process.env.EVENT_MANAGER_E2E_TEMP_DIR;
    const dbPath = process.env.EVENT_MANAGER_DB_PATH;
    const relativeDir = tempDir ? relative(tmpdir(), resolve(tempDir)) : '';
    if (
      !tempDir ||
      !dbPath ||
      !relativeDir.startsWith('event-manager-e2e-') ||
      relativeDir.includes(sep) ||
      resolve(dbPath) !== join(resolve(tempDir), 'events.sqlite')
    ) {
      throw new Error('La ruta de SQLite temporal no es segura para limpieza.');
    }
    rmSync(tempDir, { recursive: true, force: true });
    delete process.env.EVENT_MANAGER_E2E_TEMP_DIR;
    delete process.env.EVENT_MANAGER_DB_PATH;
  });

  it('responde en /health con SQLite conectado', async () => {
    const response = await supertest(
      app.getHttpServer() as Parameters<typeof supertest>[0],
    )
      .get('/health')
      .expect(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      database: 'connected',
    });
  });

  it('registra y consulta CREATE, UPDATE, DELETE y QUERY en sus cuatro tablas', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof supertest>[0];
    const event = {
      source: 'ci-test',
      entity: 'rodada',
      title: 'Evento de integracion',
      description: 'Prueba e2e',
      payload: { id: 1 },
    };

    for (const action of ['CREATE', 'UPDATE', 'DELETE', 'QUERY']) {
      await supertest(httpServer)
        .post('/events')
        .send({ ...event, action })
        .expect(201)
        .expect({ ok: true });
    }

    const history = await supertest(httpServer).get('/events').expect(200);
    const items = history.body as Array<{ action: string }>;
    expect(items).toHaveLength(4);
    expect(items.map((item) => item.action).sort()).toEqual([
      'CREATE',
      'DELETE',
      'QUERY',
      'UPDATE',
    ]);
    expect(history.headers['x-total-count']).toBe('4');

    const bySource = await supertest(httpServer)
      .get('/events/source/ci-test')
      .expect(200);
    expect(bySource.body).toHaveLength(4);
    const byEntity = await supertest(httpServer)
      .get('/events/entity/rodada')
      .expect(200);
    expect(byEntity.body).toHaveLength(4);

    const stats = await supertest(httpServer).get('/stats').expect(200);
    expect(stats.body).toMatchObject({
      create: 1,
      update: 1,
      delete: 1,
      query: 1,
      total: 4,
    });
  });

  it('mantiene la validacion HTTP de eventos', async () => {
    await supertest(app.getHttpServer() as Parameters<typeof supertest>[0])
      .post('/events')
      .send({
        source: 'ci-test',
        entity: 'rodada',
        action: 'INVALID',
        title: 'Evento invalido',
        description: 'Debe rechazarse',
        payload: { id: 2 },
      })
      .expect(400);
  });
});
