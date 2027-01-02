import { HttpStatus } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { AppModule } from '@src/app.module.js';
import { configureHttpApp } from '@src/http/http-app.config.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

/** FRONTEND_URL in the vitest config. */
const FRONTEND = 'http://localhost:5173';

/** The app as `main.ts` builds it, with `TRUST_PROXY` set to `trustProxy` while it is configured. */
async function startApp(trustProxy?: string) {
  const throttlerStorage = new ResettableThrottlerStorage();
  const module: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(STORAGE_MODULE_OPTIONS)
    .useValue({
      default: MEDIA_DISK,
      disks: { [MEDIA_DISK]: new InMemoryDisk() },
    })
    .overrideProvider(getStorageToken())
    .useValue(throttlerStorage)
    .overrideProvider(MailTransport)
    .useValue(new InMemoryMailTransport())
    .compile();
  const app = module.createNestApplication<NestExpressApplication>();
  const previous = process.env.TRUST_PROXY;
  if (trustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = trustProxy;
  try {
    configureHttpApp(app);
  } finally {
    if (previous === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = previous;
  }
  await app.init();
  return { app, throttlerStorage };
}

/** Sends `count` unauthenticated GET /me (401 each) as the client `ip` behind one proxy. */
async function hitAs(app: NestExpressApplication, ip: string, count: number) {
  for (let i = 0; i < count; i++) {
    await request(app.getHttpServer())
      .get('/me')
      .set('X-Forwarded-For', ip)
      .expect(HttpStatus.UNAUTHORIZED);
  }
}

describe('HTTP edge: CORS and trust proxy (e2e)', () => {
  describe('CORS', () => {
    let app: NestExpressApplication;
    let throttlerStorage: ResettableThrottlerStorage;

    beforeAll(async () => {
      ({ app, throttlerStorage } = await startApp());
    });

    afterEach(() => {
      throttlerStorage.reset();
    });

    afterAll(async () => {
      await app.close();
    });

    it('answers a preflight from FRONTEND_URL with its origin, credentials and the Authorization header', async () => {
      const response = await request(app.getHttpServer())
        .options('/tracks')
        .set('Origin', FRONTEND)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'authorization,content-type')
        .expect(HttpStatus.NO_CONTENT);

      expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(response.headers['access-control-allow-methods']).toBe(
        'GET,POST,PUT,DELETE',
      );
      expect(
        response.headers['access-control-allow-headers'].toLowerCase(),
      ).toBe('authorization,content-type,range');
    });

    it('lets the front-end read the download name and the seek headers of an answer', async () => {
      const response = await request(app.getHttpServer())
        .get('/me')
        .set('Origin', FRONTEND)
        .expect(HttpStatus.UNAUTHORIZED);

      expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(response.headers['access-control-expose-headers']).toBe(
        'Content-Disposition,Content-Range,Accept-Ranges,Content-Length',
      );
      expect(response.headers.vary).toMatch(/Origin/);
    });

    it.each(['http://evil.example', 'http://localhost:5174', 'null'])(
      'gives no CORS permission to the origin %s',
      async (origin) => {
        const preflight = await request(app.getHttpServer())
          .options('/tracks')
          .set('Origin', origin)
          .set('Access-Control-Request-Method', 'DELETE');
        const simple = await request(app.getHttpServer())
          .get('/me')
          .set('Origin', origin);

        // Without Access-Control-Allow-Origin the browser grants nothing (`cors` still sends
        // Allow-Credentials and Expose-Headers to everyone, which grant nothing on their own).
        for (const response of [preflight, simple]) {
          expect(
            response.headers['access-control-allow-origin'],
          ).toBeUndefined();
        }
      },
    );
  });

  describe('trust proxy', () => {
    it('without TRUST_PROXY ignores X-Forwarded-For: two "clients" behind it share one per-IP limit', async () => {
      const { app } = await startApp();
      try {
        await hitAs(app, '203.0.113.1', 100);

        await request(app.getHttpServer())
          .get('/me')
          .set('X-Forwarded-For', '203.0.113.2')
          .expect(HttpStatus.TOO_MANY_REQUESTS);
      } finally {
        await app.close();
      }
    });

    it('with TRUST_PROXY=1 counts the per-IP limit per client address behind the proxy', async () => {
      const { app } = await startApp('1');
      try {
        await hitAs(app, '203.0.113.1', 100);

        await request(app.getHttpServer())
          .get('/me')
          .set('X-Forwarded-For', '203.0.113.1')
          .expect(HttpStatus.TOO_MANY_REQUESTS);
        await hitAs(app, '203.0.113.2', 1);
      } finally {
        await app.close();
      }
    });

    it('with TRUST_PROXY=1 takes only the address the proxy added, so a client cannot pick its own', async () => {
      const { app } = await startApp('1');
      try {
        // The proxy appends the real client (203.0.113.9) after whatever the client sent.
        for (let i = 0; i < 100; i++) {
          await request(app.getHttpServer())
            .get('/me')
            .set('X-Forwarded-For', `198.51.100.${i}, 203.0.113.9`)
            .expect(HttpStatus.UNAUTHORIZED);
        }

        await request(app.getHttpServer())
          .get('/me')
          .set('X-Forwarded-For', '198.51.100.200, 203.0.113.9')
          .expect(HttpStatus.TOO_MANY_REQUESTS);
      } finally {
        await app.close();
      }
    });
  });
});
