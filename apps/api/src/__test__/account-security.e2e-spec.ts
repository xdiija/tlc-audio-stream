import { HttpStatus, INestApplication, Logger } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { AppModule } from '@src/app.module.js';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { refreshCookie, refreshTokenOf } from '@src/__test__/support/auth.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

const PASSWORD_A = 'alpha password one';
const PASSWORD_B = 'bravo password two';
const NEW_PASSWORD_A = 'alpha password new';
const RESET_PASSWORD_A = 'alpha password reset';
const SECRETS = [
  PASSWORD_A,
  PASSWORD_B,
  NEW_PASSWORD_A,
  RESET_PASSWORD_A,
  '$scrypt$',
];

describe('Account security (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let prisma: PrismaService;
  const mailbox = new InMemoryMailTransport();
  const throttlerStorage = new ResettableThrottlerStorage();
  /** Every response body and every log line, as text. */
  const bodies: string[] = [];
  const logs: string[] = [];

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
    prisma = module.get(PrismaService);
  });

  beforeEach(() => {
    // Everything the app prints: Nest's ConsoleLogger writes to stdout/stderr directly.
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk: unknown) => {
        logs.push(String(chunk));
        return true;
      });
    }
    for (const method of ['log', 'error', 'warn', 'info', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args.map((arg) => String(arg)).join(' '));
      });
    }
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    throttlerStorage.reset();
    await module.get(UserRepository).clear();
    mailbox.clear();
    bodies.length = 0;
    logs.length = 0;
  });

  afterAll(async () => {
    await module.close();
  });

  /** A request whose response body is kept for the scan. */
  async function call(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    {
      token,
      body,
      cookie,
    }: { token?: string; body?: object; cookie?: string } = {},
  ) {
    let req = request(app.getHttpServer())[method](path);
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    if (cookie) req = req.set('Cookie', cookie);
    const response = await req.send(body ?? {});
    bodies.push(response.text ?? '');
    return response;
  }

  async function mailTo(email: string, subject: string) {
    await vi.waitFor(() => {
      expect(mailbox.filter({ to: email, subject })).toHaveLength(1);
    });
    return mailbox.filter({ to: email, subject })[0];
  }

  /** Two accounts, and every route of the spec, failures included. */
  async function exerciseEveryRoute() {
    const a = (
      await call('post', '/auth/signup', {
        body: { email: 'a@example.com', password: PASSWORD_A, name: 'A' },
      })
    ).body;
    const b = (
      await call('post', '/auth/signup', {
        body: { email: 'b@example.com', password: PASSWORD_B, name: 'B' },
      })
    ).body;
    await call('post', '/auth/signup', {
      body: { email: 'a@example.com', password: PASSWORD_A, name: 'A' },
    });
    await call('post', '/auth/signup', {
      body: { email: 'bad', password: PASSWORD_A, name: 'A' },
    });
    await call('post', '/auth/login', {
      body: { email: 'a@example.com', password: PASSWORD_B },
    });
    const loginA = refreshTokenOf(
      await call('post', '/auth/login', {
        body: { email: 'a@example.com', password: PASSWORD_A },
      }),
    ) as string;
    await call('get', '/me', { token: a.accessToken });
    const verifyMail = await mailTo('a@example.com', 'Confirme seu e-mail');
    await call('post', '/auth/verify-email', {
      body: {
        token: verifyMail.link(/verify-email/).searchParams.get('token'),
      },
    });
    await call('post', '/auth/verify-email', { body: { token: 'nope' } });
    await call('post', '/auth/verify-email/resend', { token: a.accessToken });
    await call('post', '/auth/verify-email/resend', { token: b.accessToken });
    const refreshedResponse = await call('post', '/auth/refresh', {
      cookie: refreshCookie(loginA),
    });
    const refreshed = {
      accessToken: refreshedResponse.body.accessToken as string,
      refreshToken: refreshTokenOf(refreshedResponse) as string,
    };
    await call('post', '/auth/refresh', { cookie: refreshCookie(loginA) });
    await call('post', '/auth/logout', {
      token: refreshed.accessToken,
      cookie: refreshCookie(refreshed.refreshToken),
    });
    await call('put', '/me/password', {
      token: a.accessToken,
      body: { currentPassword: PASSWORD_B, newPassword: NEW_PASSWORD_A },
    });
    const changed = (
      await call('put', '/me/password', {
        token: a.accessToken,
        body: { currentPassword: PASSWORD_A, newPassword: NEW_PASSWORD_A },
      })
    ).body;
    const forgot = await call('post', '/auth/password/forgot', {
      body: { email: 'a@example.com' },
    });
    const resetMail = await mailTo('a@example.com', 'Redefina sua senha');
    const code = /é (\d{6})/.exec(resetMail.text ?? '')?.[1];
    await call('post', '/auth/password/reset', {
      body: { token: 'nope', password: RESET_PASSWORD_A },
    });
    await call('post', '/auth/password/reset-code', {
      cookie: (forgot.headers['set-cookie'] as unknown as string[])
        .map((c) => c.split(';')[0])
        .join('; '),
      body: { email: 'a@example.com', code, password: RESET_PASSWORD_A },
    });
    await call('delete', '/me', {
      token: changed.accessToken,
      body: { password: PASSWORD_A },
    });
    return { a, b, changed };
  }

  it('SEC-01 never includes a password or a password hash in a response body', async () => {
    await exerciseEveryRoute();

    expect(bodies.length).toBeGreaterThanOrEqual(20);
    for (const body of bodies) {
      for (const secret of SECRETS) {
        expect(body).not.toContain(secret);
      }
    }
  });

  it('SEC-02 never writes a password or a password hash to a log line', async () => {
    await exerciseEveryRoute();
    // The capture works: a line logged through Nest's Logger lands in `logs`.
    new Logger('Probe').error('probe line');

    expect(logs.join('\n')).toContain('probe line');
    for (const line of logs) {
      for (const secret of SECRETS) {
        expect(line).not.toContain(secret);
      }
    }
  });

  it("SEC-03 never lets one user's actions change another's account, whatever ids the body carries", async () => {
    const a = (
      await call('post', '/auth/signup', {
        body: { email: 'a@example.com', password: PASSWORD_A, name: 'A' },
      })
    ).body;
    const bResponse = await call('post', '/auth/signup', {
      body: { email: 'b@example.com', password: PASSWORD_B, name: 'B' },
    });
    const b = {
      ...bResponse.body,
      refreshToken: refreshTokenOf(bResponse) as string,
    };
    const bBefore = await prisma.user.findUnique({ where: { id: b.user.id } });

    const me = await call('get', '/me', { token: a.accessToken });
    await call('put', '/me/password', {
      token: a.accessToken,
      body: {
        id: b.user.id,
        userId: b.user.id,
        currentPassword: PASSWORD_A,
        newPassword: NEW_PASSWORD_A,
      },
    }).then((r) => expect(r.status).toBe(HttpStatus.OK));
    await call('post', '/auth/verify-email/resend', {
      token: a.accessToken,
      body: { userId: b.user.id },
    });
    // B's own refresh token, sent with A's access token: answered like an unknown one, left alone.
    await call('post', '/auth/logout', {
      token: a.accessToken,
      body: { userId: b.user.id },
      cookie: refreshCookie(b.refreshToken),
    }).then((r) => expect(r.status).toBe(HttpStatus.NO_CONTENT));
    await call('delete', '/me', {
      token: a.accessToken,
      body: { id: b.user.id, userId: b.user.id, password: NEW_PASSWORD_A },
    }).then((r) => expect(r.status).toBe(HttpStatus.NO_CONTENT));

    expect(me.body.id).toBe(a.user.id);
    expect(
      await prisma.user.findUnique({ where: { id: a.user.id } }),
    ).toBeNull();
    expect(await prisma.user.findUnique({ where: { id: b.user.id } })).toEqual(
      bBefore,
    );
    expect(mailbox.filter({ to: 'b@example.com' })).toHaveLength(1);
    await call('post', '/auth/refresh', {
      cookie: refreshCookie(b.refreshToken),
    }).then((r) => expect(r.status).toBe(HttpStatus.OK));
    await call('post', '/auth/login', {
      body: { email: 'b@example.com', password: PASSWORD_B },
    }).then((r) => expect(r.status).toBe(HttpStatus.OK));
  });
});

describe('Production boot (e2e)', () => {
  it('SEC-01 boots with NODE_ENV=production: every store the features use is real', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const module = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(STORAGE_MODULE_OPTIONS)
        .useValue({
          default: MEDIA_DISK,
          disks: { [MEDIA_DISK]: new InMemoryDisk() },
        })
        .compile();
      const app = module.createNestApplication();

      await expect(app.init()).resolves.toBe(app);

      await app.close();
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
