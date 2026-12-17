import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

// Safe throwaway values; this test never touches the database.
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/test';
process.env.JWT_ACCESS_SECRET ??= 'test-only-secret-test-only-secret-1234';
process.env.MOCK_GATEWAY_SECRET ??= 'test-only-gateway-test-only-gateway-12';

const { AppModule } = await import('../src/app.module.js');
const { configureApp } = await import('../src/app.setup.js');

describe('API basics (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health answers without the database', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200, { status: 'ok' });
  });

  it('unknown paths use the standard error shape', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
    expect(res.body).toMatchObject({ code: 'NOT_FOUND', fields: {} });
  });

  it('signed-in routes need a token', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/cards').expect(401);
    expect(res.body).toMatchObject({ code: 'NOT_SIGNED_IN', fields: {} });
    expect(typeof res.body.requestId).toBe('string');
  });

  it('a bad near= value is a validation error', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/stations?near=abc').expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.fields).toHaveProperty('near');
  });
});
