import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { AppModule } from '@src/app.module.js';
import {
  refreshCookie,
  signUp,
  TEST_PASSWORD,
} from '@src/__test__/support/auth.js';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

describe('Attempt limits (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  const mailbox = new InMemoryMailTransport();
  const throttlerStorage = new ResettableThrottlerStorage();

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({
        default: MEDIA_DISK,
        disks: { [MEDIA_DISK]: new InMemoryDisk() },
      })
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .overrideProvider(getStorageToken())
      .useValue(throttlerStorage)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    throttlerStorage.reset();
  });

  afterEach(async () => {
    await module.get(UserRepository).clear();
    mailbox.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  const post = (path: string, body: object, token?: string) => {
    const req = request(app.getHttpServer()).post(path).send(body);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  it('LIM-01 answers the 6th login with one email in 15 minutes with 429, even with the right password', async () => {
    await signUp(app, { email: 'lim@example.com' });

    for (let i = 0; i < 5; i++) {
      await post('/auth/login', {
        email: 'lim@example.com',
        password: 'wrong password',
      }).expect(HttpStatus.UNAUTHORIZED);
    }
    const sixth = await post('/auth/login', {
      email: 'LIM@example.com',
      password: TEST_PASSWORD,
    }).expect(HttpStatus.TOO_MANY_REQUESTS);

    expect(sixth.body.accessToken).toBeUndefined();
    // Another email from the same IP has its own count.
    await post('/auth/login', {
      email: 'other@example.com',
      password: 'wrong password',
    }).expect(HttpStatus.UNAUTHORIZED);
  });

  it('LIM-01 lets the login through again after 15 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const start = Date.now();
      await signUp(app, { email: 'later@example.com' });
      for (let i = 0; i < 6; i++) {
        await post('/auth/login', {
          email: 'later@example.com',
          password: 'wrong password',
        });
      }

      vi.setSystemTime(start + 15 * 60_000 + 5_000);

      await post('/auth/login', {
        email: 'later@example.com',
        password: TEST_PASSWORD,
      }).expect(HttpStatus.OK);
    } finally {
      vi.useRealTimers();
    }
  });

  it('LIM-01 answers the 6th forgot-password request with 429 and sends no 6th email', async () => {
    await signUp(app, { email: 'flood@example.com' });

    for (let i = 0; i < 5; i++) {
      await post('/auth/password/forgot', {
        email: 'flood@example.com',
      }).expect(HttpStatus.ACCEPTED);
    }
    await vi.waitFor(() => {
      expect(
        mailbox.filter({
          to: 'flood@example.com',
          subject: 'Redefina sua senha',
        }),
      ).toHaveLength(5);
    });

    await post('/auth/password/forgot', {
      email: 'flood@example.com',
    }).expect(HttpStatus.TOO_MANY_REQUESTS);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(
      mailbox.filter({
        to: 'flood@example.com',
        subject: 'Redefina sua senha',
      }),
    ).toHaveLength(5);
  });

  it('LIM-01 answers the 6th reset-code attempt with 429', async () => {
    const body = {
      email: 'codes@example.com',
      code: '000000',
      password: 'a brand new password',
    };
    for (let i = 0; i < 5; i++) {
      await post('/auth/password/reset-code', body).expect(
        HttpStatus.BAD_REQUEST,
      );
    }

    await post('/auth/password/reset-code', body).expect(
      HttpStatus.TOO_MANY_REQUESTS,
    );
  });

  it('LIM-01 answers the 6th verification resend of one user with 429 and sends no email for it', async () => {
    const { accessToken } = await signUp(app, { email: 'resend@example.com' });
    const other = await signUp(app, { email: 'resend2@example.com' });

    for (let i = 0; i < 5; i++) {
      await post('/auth/verify-email/resend', {}, accessToken).expect(
        HttpStatus.ACCEPTED,
      );
    }
    await post('/auth/verify-email/resend', {}, accessToken).expect(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    // Another user from the same IP has its own count.
    await post('/auth/verify-email/resend', {}, other.accessToken).expect(
      HttpStatus.ACCEPTED,
    );

    await new Promise((resolve) => setTimeout(resolve, 200));
    // 1 at sign-up + 5 resends.
    expect(mailbox.filter({ to: 'resend@example.com' })).toHaveLength(6);
  });

  it('LIM-01 counts resends per user even when each body carries another email', async () => {
    const { accessToken } = await signUp(app, { email: 'dodge@example.com' });

    for (let i = 0; i < 5; i++) {
      await post(
        '/auth/verify-email/resend',
        { email: `decoy-${i}@example.com` },
        accessToken,
      ).expect(HttpStatus.ACCEPTED);
    }

    await post(
      '/auth/verify-email/resend',
      { email: 'decoy-5@example.com' },
      accessToken,
    ).expect(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('LIM-02 answers the 101st request within a minute from one IP with 429, across routes', async () => {
    for (let i = 0; i < 50; i++) {
      await request(app.getHttpServer())
        .get('/me')
        .expect(HttpStatus.UNAUTHORIZED);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', refreshCookie('x'))
        .expect(HttpStatus.UNAUTHORIZED);
    }

    await request(app.getHttpServer())
      .get('/me')
      .expect(HttpStatus.TOO_MANY_REQUESTS);
  });
});
