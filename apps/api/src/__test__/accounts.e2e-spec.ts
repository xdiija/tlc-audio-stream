import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { TokenService } from '@nestjs/authentication';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { AppModule } from '@src/app.module.js';
import {
  refreshCookie,
  refreshTokenOf,
  signUp,
  TEST_PASSWORD,
} from '@src/__test__/support/auth.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { TrackRepository } from '@src/persistence/repository/track.repository.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

describe('Accounts (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let prisma: PrismaService;
  const disk = new InMemoryDisk();
  const throttlerStorage = new ResettableThrottlerStorage();
  const mailbox = new InMemoryMailTransport();

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ default: MEDIA_DISK, disks: { [MEDIA_DISK]: disk } })
      // Each test starts with no request counted against the limits.
      .overrideProvider(getStorageToken())
      .useValue(throttlerStorage)
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .compile();
    app = module.createNestApplication();
    await app.init();
    prisma = module.get(PrismaService);
  });

  afterEach(async () => {
    throttlerStorage.reset();
    await module.get(TrackRepository).clear();
    await module.get(UserRepository).clear();
    disk.clear();
    mailbox.clear();
  });

  afterAll(async () => {
    await module.close();
  });

  describe('POST /auth/signup', () => {
    it('AUTH-01 answers 201 with the new user and a token pair', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: 'ana@example.com',
          password: TEST_PASSWORD,
          name: 'Ana',
        })
        .expect(HttpStatus.CREATED);

      expect(response.body).toEqual({
        user: {
          id: expect.any(String),
          email: 'ana@example.com',
          name: 'Ana',
          emailVerified: false,
          createdAt: expect.any(String),
        },
        accessToken: expect.any(String),
        expiresIn: 900,
      });
      expect(refreshTokenOf(response)).toEqual(expect.any(String));
      const row = await prisma.user.findUnique({
        where: { id: response.body.user.id },
      });
      expect(row?.email).toBe('ana@example.com');
    });

    it('AUTH-06 stores the email trimmed, NFC and lowercased, and the name trimmed', async () => {
      const { user } = await signUp(app, {
        email: '  Jose\u0301@Example.COM ',
        name: '  José Silva ',
      });

      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row?.email).toBe('jos\u00e9@example.com');
      expect(row?.name).toBe('José Silva');
      expect(user.email).toBe('jos\u00e9@example.com');
    });

    it('AUTH-07 stores only a scrypt hash of the password', async () => {
      const { user } = await signUp(app);

      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row?.passwordHash.startsWith('$scrypt$')).toBe(true);
      expect(row?.passwordHash).not.toContain(TEST_PASSWORD);
    });
  });

  describe('POST /auth/signup validation', () => {
    const valid = {
      email: 'carla@example.com',
      password: TEST_PASSWORD,
      name: 'Carla',
    };

    async function expectRefused(body: Record<string, unknown>) {
      const response = await request(app.getHttpServer())
        .post('/auth/signup')
        .send(body)
        .expect(HttpStatus.BAD_REQUEST);
      expect(await prisma.user.count()).toBe(0);
      return response;
    }

    it('AUTH-02 answers 400 for an invalid email and creates no account', async () => {
      await expectRefused({ ...valid, email: 'not-an-email' });
      await expectRefused({ ...valid, email: 42 });
      await expectRefused({
        ...valid,
        email: `${'a'.repeat(243)}@example.com`,
      });
      await expectRefused({ password: valid.password, name: valid.name });
    });

    it('AUTH-03 answers 400 for a password outside 8 to 128 characters and creates no account', async () => {
      await expectRefused({ ...valid, password: '1234567' });
      await expectRefused({ ...valid, password: 'a'.repeat(129) });
      await expectRefused({ ...valid, password: 12345678 });
    });

    it('AUTH-04 answers 400 for a name outside 1 to 100 characters and creates no account', async () => {
      await expectRefused({ ...valid, name: '   ' });
      await expectRefused({ ...valid, name: 'a'.repeat(101) });
      await expectRefused({ ...valid, name: ['Carla'] });
    });

    it('AUTH-04 accepts a name of 100 characters after trim', async () => {
      const { user } = await signUp(app, { name: ` ${'n'.repeat(100)} ` });
      expect(user.name).toBe('n'.repeat(100));
    });

    it('AUTH-05 answers 409 "Email already registered." for an email in another case and spacing', async () => {
      await signUp(app, { email: 'dani@example.com' });

      const response = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({ ...valid, email: '  DANI@Example.com ' })
        .expect(HttpStatus.CONFLICT);

      expect(response.body.message).toBe('Email already registered.');
      expect(await prisma.user.count()).toBe(1);
    });

    it('AUTH-05 lets only one of two simultaneous sign-ups with one email through', async () => {
      const statuses = await Promise.all(
        [1, 2].map(async () => {
          const response = await request(app.getHttpServer())
            .post('/auth/signup')
            .send({ ...valid, email: 'race@example.com' });
          return response.status;
        }),
      );

      expect([...statuses].sort((a, b) => a - b)).toEqual([201, 409]);
      expect(await prisma.user.count()).toBe(1);
    });
  });

  describe('POST /auth/login', () => {
    const login = (body: Record<string, unknown>) =>
      request(app.getHttpServer()).post('/auth/login').send(body);

    it('AUTH-08 answers 200 with a token pair for the right password, the email in any case', async () => {
      const { user } = await signUp(app, { email: 'eva@example.com' });

      const response = await login({
        email: '  EVA@Example.COM ',
        password: TEST_PASSWORD,
      }).expect(HttpStatus.OK);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
      });
      expect(refreshTokenOf(response)).toEqual(expect.any(String));
      const me = await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(HttpStatus.OK);
      expect(me.body.id).toBe(user.id);
    });

    it('AUTH-09 answers 401 with the same body for an unknown email and a wrong password', async () => {
      await signUp(app, { email: 'fabi@example.com' });

      const wrongPassword = await login({
        email: 'fabi@example.com',
        password: 'wrong password',
      }).expect(HttpStatus.UNAUTHORIZED);
      const unknownEmail = await login({
        email: 'nobody@example.com',
        password: TEST_PASSWORD,
      }).expect(HttpStatus.UNAUTHORIZED);

      expect(wrongPassword.body.message).toBe('Invalid email or password.');
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('AUTH-09 answers 401, not 400, for a malformed email or a missing password', async () => {
      const expected = {
        message: 'Invalid email or password.',
        error: 'Unauthorized',
        statusCode: 401,
      };
      const malformed = await login({
        email: 'nobody',
        password: TEST_PASSWORD,
      }).expect(HttpStatus.UNAUTHORIZED);
      await signUp(app, { email: 'gil@example.com' });
      const noPassword = await login({ email: 'gil@example.com' }).expect(
        HttpStatus.UNAUTHORIZED,
      );

      expect(malformed.body).toEqual(expected);
      expect(noPassword.body).toEqual(expected);
    });
  });

  describe('POST /auth/refresh and /auth/logout', () => {
    const refresh = (refreshToken: string | undefined) => {
      const req = request(app.getHttpServer()).post('/auth/refresh');
      return refreshToken === undefined
        ? req
        : req.set('Cookie', refreshCookie(refreshToken));
    };
    const me = (accessToken: string) =>
      request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${accessToken}`);

    it('AUTH-10 answers 200 with a new pair and spends the token sent', async () => {
      const { user, refreshToken } = await signUp(app);

      const response = await refresh(refreshToken).expect(HttpStatus.OK);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
      });
      expect(refreshTokenOf(response)).toEqual(expect.any(String));
      expect(refreshTokenOf(response)).not.toBe(refreshToken);
      await me(response.body.accessToken).expect(HttpStatus.OK);
      const rows = await prisma.refreshToken.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows).toHaveLength(2);
      expect(rows.filter((row) => row.usedAt !== null)).toHaveLength(1);
    });

    it('AUTH-11 answers 401 to a spent token and then refuses its successor too', async () => {
      const { refreshToken } = await signUp(app);
      const first = await refresh(refreshToken).expect(HttpStatus.OK);

      await refresh(refreshToken).expect(HttpStatus.UNAUTHORIZED);

      await refresh(refreshTokenOf(first)).expect(HttpStatus.UNAUTHORIZED);
    });

    it('AUTH-11 answers 401 to a token that was never issued', async () => {
      await refresh('never-issued').expect(HttpStatus.UNAUTHORIZED);
      await refresh(undefined).expect(HttpStatus.UNAUTHORIZED);
    });

    it("AUTH-12 ends only the logged-out device's sign-in", async () => {
      const { user } = await signUp(app, { email: 'hugo@example.com' });
      const login = () =>
        request(app.getHttpServer())
          .post('/auth/login')
          .send({ email: 'hugo@example.com', password: TEST_PASSWORD })
          .expect(HttpStatus.OK);
      const signIn = async () => {
        const response = await login();
        return {
          accessToken: response.body.accessToken as string,
          refreshToken: refreshTokenOf(response) as string,
        };
      };
      const phone = await signIn();
      const laptop = await signIn();

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${phone.accessToken}`)
        .set('Cookie', refreshCookie(phone.refreshToken))
        .expect(HttpStatus.NO_CONTENT);

      await refresh(phone.refreshToken).expect(HttpStatus.UNAUTHORIZED);
      const renewed = await refresh(laptop.refreshToken).expect(HttpStatus.OK);
      const meResponse = await me(renewed.body.accessToken).expect(
        HttpStatus.OK,
      );
      expect(meResponse.body.id).toBe(user.id);
    });

    it('AUTH-12 answers 401 to a logout without an access token', async () => {
      const { refreshToken } = await signUp(app);

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', refreshCookie(refreshToken))
        .expect(HttpStatus.UNAUTHORIZED);
      await refresh(refreshToken).expect(HttpStatus.OK);
    });

    it('AUTH-17 keeps accepting an access token issued before the logout until it expires', async () => {
      const { accessToken, refreshToken } = await signUp(app);

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', refreshCookie(refreshToken))
        .expect(HttpStatus.NO_CONTENT);

      await me(accessToken).expect(HttpStatus.OK);
    });
  });

  describe('email verification', () => {
    /** Mail is sent without being awaited: wait until it is in the mailbox. */
    async function mailTo(email: string, count = 1) {
      await vi.waitFor(() => {
        expect(mailbox.filter({ to: email })).toHaveLength(count);
      });
      return mailbox.filter({ to: email })[count - 1];
    }
    async function tokenFor(email: string, count = 1) {
      const mail = await mailTo(email, count);
      return mail.link(/verify-email/).searchParams.get('token');
    }
    const verify = (token: unknown) =>
      request(app.getHttpServer()).post('/auth/verify-email').send({ token });
    const me = (accessToken: string) =>
      request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${accessToken}`);

    it('VER-01 emails the new address a link to FRONTEND_URL/verify-email with a token', async () => {
      await signUp(app, { email: 'iris@example.com' });

      const mail = await mailTo('iris@example.com');
      const link = mail.link(/verify-email/);
      expect(`${link.origin}${link.pathname}`).toBe(
        'http://localhost:5173/verify-email',
      );
      expect(link.searchParams.get('token')).toMatch(/^[\w-]{20,}$/);
      expect(mail.text).toContain(link.href);
    });

    it('VER-02 verifies the email with the emailed token', async () => {
      const { accessToken } = await signUp(app, { email: 'joao@example.com' });

      const response = await verify(await tokenFor('joao@example.com')).expect(
        HttpStatus.OK,
      );

      expect(response.body).toEqual({ emailVerified: true });
      const profile = await me(accessToken).expect(HttpStatus.OK);
      expect(profile.body.emailVerified).toBe(true);
    });

    it('VER-03 answers 400 "Invalid or expired token." to a used token and changes nothing', async () => {
      await signUp(app, { email: 'kai@example.com' });
      const token = await tokenFor('kai@example.com');
      await verify(token).expect(HttpStatus.OK);

      const response = await verify(token).expect(HttpStatus.BAD_REQUEST);

      expect(response.body.message).toBe('Invalid or expired token.');
    });

    it('VER-03 answers 400 to an unknown token', async () => {
      const response = await verify('unknown-token').expect(
        HttpStatus.BAD_REQUEST,
      );
      expect(response.body.message).toBe('Invalid or expired token.');
      await verify(undefined).expect(HttpStatus.BAD_REQUEST);
    });

    it('VER-03 answers 400 to a token older than 24 hours and leaves the email unverified', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const start = Date.now();
        const { accessToken } = await signUp(app, { email: 'lia@example.com' });
        const token = await tokenFor('lia@example.com');

        vi.setSystemTime(start + 24 * 60 * 60_000 + 5_000);
        const response = await verify(token).expect(HttpStatus.BAD_REQUEST);

        expect(response.body.message).toBe('Invalid or expired token.');
        vi.setSystemTime(start);
        const profile = await me(accessToken).expect(HttpStatus.OK);
        expect(profile.body.emailVerified).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('VER-04 answers 202 to a resend and emails a new link that works', async () => {
      const { accessToken } = await signUp(app, { email: 'max@example.com' });
      await mailTo('max@example.com');

      await request(app.getHttpServer())
        .post('/auth/verify-email/resend')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(HttpStatus.ACCEPTED);

      const second = await tokenFor('max@example.com', 2);
      await verify(second).expect(HttpStatus.OK);
    });

    it('VER-04 answers 409 "Email already verified." and sends nothing once verified', async () => {
      const { accessToken } = await signUp(app, { email: 'nina@example.com' });
      await verify(await tokenFor('nina@example.com')).expect(HttpStatus.OK);

      const response = await request(app.getHttpServer())
        .post('/auth/verify-email/resend')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(HttpStatus.CONFLICT);

      expect(response.body.message).toBe('Email already verified.');
      expect(mailbox.filter({ to: 'nina@example.com' })).toHaveLength(1);
    });

    it('VER-05 answers POST /tracks of an unverified user with 403 email_unverified and stores no file', async () => {
      const { accessToken } = await signUp(app);

      const response = await request(app.getHttpServer())
        .post('/tracks')
        .set('Authorization', `Bearer ${accessToken}`)
        // Small (a real 1 s MP3): the answer comes before a large body would finish uploading.
        // Uploaded by a verified user it would be stored: only the guard keeps it out.
        .attach('audio', './test/fixtures/short.mp3', {
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.FORBIDDEN);

      expect(response.body.errorCode).toBe('email_unverified');
      expect(disk.keys()).toEqual([]);
    });

    // Listening goes through a signed link from stream-url since user-library (LINK-09).
    it('VER-05 answers GET /tracks/:id/stream-url of an unverified user with 403 email_unverified', async () => {
      const { accessToken } = await signUp(app);

      const response = await request(app.getHttpServer())
        .get('/tracks/45705b56-a47f-4869-b736-8f6626c940f8/stream-url')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(HttpStatus.FORBIDDEN);

      expect(response.body.errorCode).toBe('email_unverified');
    });

    it('VER-05 lets the user upload once the email is verified', async () => {
      const { accessToken } = await signUp(app, { email: 'olga@example.com' });
      await verify(await tokenFor('olga@example.com')).expect(HttpStatus.OK);

      await request(app.getHttpServer())
        .post('/tracks')
        .set('Authorization', `Bearer ${accessToken}`)
        .attach('audio', './test/fixtures/sample.mp3', {
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.CREATED);
    });
  });

  describe('password reset', () => {
    const NEW_PASSWORD = 'a brand new password';
    const forgot = (email: unknown) =>
      request(app.getHttpServer())
        .post('/auth/password/forgot')
        .send({ email });
    const login = (email: string, password: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password });
    async function resetMail(email: string, count = 1) {
      await vi.waitFor(() => {
        expect(
          mailbox.filter({ to: email, subject: 'Redefina sua senha' }),
        ).toHaveLength(count);
      });
      const mail = mailbox.filter({ to: email, subject: 'Redefina sua senha' })[
        count - 1
      ];
      return {
        mail,
        token: mail.link(/reset-password/).searchParams.get('token'),
        code: /Seu código para redefinir a senha é (\d{6})/.exec(
          mail.text ?? '',
        )?.[1],
      };
    }
    const cookiesOf = (response: request.Response) =>
      (response.headers['set-cookie'] as unknown as string[])
        .map((cookie) => cookie.split(';')[0])
        .join('; ');

    it('PWD-01 answers 202 with the same body for a known and an unknown email, and mails only the known one', async () => {
      await signUp(app, { email: 'paula@example.com' });

      const known = await forgot('paula@example.com').expect(
        HttpStatus.ACCEPTED,
      );
      const unknown = await forgot('ghost@example.com').expect(
        HttpStatus.ACCEPTED,
      );

      expect(known.body).toEqual({});
      expect(unknown.body).toEqual(known.body);
      const { mail, token, code } = await resetMail('paula@example.com');
      const link = mail.link(/reset-password/);
      expect(`${link.origin}${link.pathname}`).toBe(
        'http://localhost:5173/reset-password',
      );
      expect(token).toMatch(/^[\w-]{20,}$/);
      expect(code).toMatch(/^\d{6}$/);
      expect(mailbox.filter({ to: 'ghost@example.com' })).toEqual([]);
    });

    it('PWD-01 answers 400 to a malformed email', async () => {
      await forgot('not-an-email').expect(HttpStatus.BAD_REQUEST);
    });

    it('PWD-02 sets the new password with the emailed token; the old one fails with 401', async () => {
      await signUp(app, { email: 'quim@example.com' });
      await forgot('quim@example.com').expect(HttpStatus.ACCEPTED);
      const { token } = await resetMail('quim@example.com');

      await request(app.getHttpServer())
        .post('/auth/password/reset')
        .send({ token, password: NEW_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      await login('quim@example.com', NEW_PASSWORD).expect(HttpStatus.OK);
      await login('quim@example.com', TEST_PASSWORD).expect(
        HttpStatus.UNAUTHORIZED,
      );
    });

    it('PWD-03 sets the new password with the emailed code from the client that asked', async () => {
      await signUp(app, { email: 'rita@example.com' });
      const asked = await forgot('rita@example.com').expect(
        HttpStatus.ACCEPTED,
      );
      const { code } = await resetMail('rita@example.com');

      await request(app.getHttpServer())
        .post('/auth/password/reset-code')
        .set('Cookie', cookiesOf(asked))
        .send({ email: 'rita@example.com', code, password: NEW_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      await login('rita@example.com', NEW_PASSWORD).expect(HttpStatus.OK);
    });

    it('PWD-04 answers 400 "Invalid or expired token." to an unknown or used token and keeps the password', async () => {
      await signUp(app, { email: 'sara@example.com' });
      await forgot('sara@example.com').expect(HttpStatus.ACCEPTED);
      const { token } = await resetMail('sara@example.com');
      const reset = (resetToken: unknown, password: string) =>
        request(app.getHttpServer())
          .post('/auth/password/reset')
          .send({ token: resetToken, password });

      const unknown = await reset('unknown-token', NEW_PASSWORD).expect(
        HttpStatus.BAD_REQUEST,
      );
      await reset(token, NEW_PASSWORD).expect(HttpStatus.NO_CONTENT);
      const used = await reset(token, 'yet another password').expect(
        HttpStatus.BAD_REQUEST,
      );

      expect(unknown.body.message).toBe('Invalid or expired token.');
      expect(used.body.message).toBe('Invalid or expired token.');
      await login('sara@example.com', NEW_PASSWORD).expect(HttpStatus.OK);
    });

    it('PWD-04 answers 400 to a token older than 1 hour and keeps the password', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const start = Date.now();
        await signUp(app, { email: 'tom@example.com' });
        await forgot('tom@example.com').expect(HttpStatus.ACCEPTED);
        const { token } = await resetMail('tom@example.com');

        vi.setSystemTime(start + 60 * 60_000 + 5_000);
        const response = await request(app.getHttpServer())
          .post('/auth/password/reset')
          .send({ token, password: NEW_PASSWORD })
          .expect(HttpStatus.BAD_REQUEST);

        expect(response.body.message).toBe('Invalid or expired token.');
        await login('tom@example.com', TEST_PASSWORD).expect(HttpStatus.OK);
      } finally {
        vi.useRealTimers();
      }
    });

    it('PWD-04 answers 400 to a code sent by another client, or a wrong code, and keeps the password', async () => {
      await signUp(app, { email: 'uma@example.com' });
      const asked = await forgot('uma@example.com').expect(HttpStatus.ACCEPTED);
      const { code } = await resetMail('uma@example.com');

      const otherClient = await request(app.getHttpServer())
        .post('/auth/password/reset-code')
        .send({ email: 'uma@example.com', code, password: NEW_PASSWORD })
        .expect(HttpStatus.BAD_REQUEST);
      const wrongCode = await request(app.getHttpServer())
        .post('/auth/password/reset-code')
        .set('Cookie', cookiesOf(asked))
        .send({
          email: 'uma@example.com',
          code: code === '000000' ? '111111' : '000000',
          password: NEW_PASSWORD,
        })
        .expect(HttpStatus.BAD_REQUEST);

      expect(otherClient.body.message).toBe('Invalid or expired token.');
      expect(wrongCode.body.message).toBe('Invalid or expired token.');
      await login('uma@example.com', TEST_PASSWORD).expect(HttpStatus.OK);
    });

    it('PWD-04 answers 400 "Invalid or expired token." to a code sent with a malformed email', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/password/reset-code')
        .send({ email: 'not-an-email', code: '123456', password: NEW_PASSWORD })
        .expect(HttpStatus.BAD_REQUEST);

      expect(response.body.message).toBe('Invalid or expired token.');
    });

    it('PWD-05 answers 400 to a too-short new password, keeps the password, and the token still works', async () => {
      await signUp(app, { email: 'vera@example.com' });
      await forgot('vera@example.com').expect(HttpStatus.ACCEPTED);
      const { token } = await resetMail('vera@example.com');

      await request(app.getHttpServer())
        .post('/auth/password/reset')
        .send({ token, password: 'short' })
        .expect(HttpStatus.BAD_REQUEST);
      await login('vera@example.com', TEST_PASSWORD).expect(HttpStatus.OK);

      await request(app.getHttpServer())
        .post('/auth/password/reset')
        .send({ token, password: NEW_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);
    });

    it('PWD-06 refuses every refresh token the user held before the reset', async () => {
      const { refreshToken } = await signUp(app, { email: 'wil@example.com' });
      const other = await login('wil@example.com', TEST_PASSWORD).expect(
        HttpStatus.OK,
      );
      await forgot('wil@example.com').expect(HttpStatus.ACCEPTED);
      const { token } = await resetMail('wil@example.com');

      await request(app.getHttpServer())
        .post('/auth/password/reset')
        .send({ token, password: NEW_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      for (const held of [refreshToken, refreshTokenOf(other) as string]) {
        await request(app.getHttpServer())
          .post('/auth/refresh')
          .set('Cookie', refreshCookie(held))
          .expect(HttpStatus.UNAUTHORIZED);
      }
    });

    it('PWD-07 verifies the email when a reset succeeds', async () => {
      await signUp(app, { email: 'xana@example.com' });
      await forgot('xana@example.com').expect(HttpStatus.ACCEPTED);
      const { token } = await resetMail('xana@example.com');

      await request(app.getHttpServer())
        .post('/auth/password/reset')
        .send({ token, password: NEW_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      const fresh = await login('xana@example.com', NEW_PASSWORD).expect(
        HttpStatus.OK,
      );
      const profile = await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${fresh.body.accessToken}`)
        .expect(HttpStatus.OK);
      expect(profile.body.emailVerified).toBe(true);
    });

    it('PWD-07 verifies the email when a reset by code succeeds', async () => {
      await signUp(app, { email: 'yuri@example.com' });
      const asked = await forgot('yuri@example.com').expect(
        HttpStatus.ACCEPTED,
      );
      const { code } = await resetMail('yuri@example.com');

      await request(app.getHttpServer())
        .post('/auth/password/reset-code')
        .set('Cookie', cookiesOf(asked))
        .send({ email: 'yuri@example.com', code, password: NEW_PASSWORD })
        .expect(HttpStatus.NO_CONTENT);

      const row = await prisma.user.findUnique({
        where: { email: 'yuri@example.com' },
      });
      expect(row?.emailVerifiedAt).not.toBeNull();
    });

    it('MAIL-03 writes the account emails in Portuguese', async () => {
      await signUp(app, { email: 'zeca@example.com' });
      await forgot('zeca@example.com').expect(HttpStatus.ACCEPTED);

      const { mail, code } = await resetMail('zeca@example.com');
      await vi.waitFor(() => {
        expect(
          mailbox.filter({
            to: 'zeca@example.com',
            subject: 'Confirme seu e-mail',
          }),
        ).toHaveLength(1);
      });
      expect(mail.subject).toBe('Redefina sua senha');
      expect(mail.text).toContain(
        `Seu código para redefinir a senha é ${code}`,
      );
    });
  });

  describe('PUT /me/password and DELETE /me', () => {
    const NEW_PASSWORD = 'a brand new password';
    const login = (email: string, password: string) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password });
    const refresh = (refreshToken: string | undefined) =>
      request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', refreshCookie(refreshToken ?? ''));
    const changePassword = (accessToken: string, body: object) =>
      request(app.getHttpServer())
        .put('/me/password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);
    const deleteMe = (accessToken: string, body: object) =>
      request(app.getHttpServer())
        .delete('/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);

    it('PWD-08 changes the password, answers a new pair, and refuses every refresh token held before', async () => {
      const { accessToken, refreshToken } = await signUp(app, {
        email: 'alan@example.com',
      });
      const laptop = await login('alan@example.com', TEST_PASSWORD).expect(
        HttpStatus.OK,
      );

      const response = await changePassword(accessToken, {
        currentPassword: TEST_PASSWORD,
        newPassword: NEW_PASSWORD,
      }).expect(HttpStatus.OK);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
      });
      expect(refreshTokenOf(response)).toEqual(expect.any(String));
      await login('alan@example.com', NEW_PASSWORD).expect(HttpStatus.OK);
      await login('alan@example.com', TEST_PASSWORD).expect(
        HttpStatus.UNAUTHORIZED,
      );
      await refresh(refreshToken).expect(HttpStatus.UNAUTHORIZED);
      await refresh(refreshTokenOf(laptop)).expect(HttpStatus.UNAUTHORIZED);
      await refresh(refreshTokenOf(response)).expect(HttpStatus.OK);
    });

    it('AUTH-03 answers 400 to a new password outside 8 to 128 characters and keeps the password', async () => {
      const { accessToken } = await signUp(app, { email: 'bela@example.com' });

      await changePassword(accessToken, {
        currentPassword: TEST_PASSWORD,
        newPassword: 'short',
      }).expect(HttpStatus.BAD_REQUEST);

      await login('bela@example.com', TEST_PASSWORD).expect(HttpStatus.OK);
    });

    it('PWD-09 answers 403 "Current password is incorrect." and keeps the password and the tokens', async () => {
      const { accessToken, refreshToken } = await signUp(app, {
        email: 'caio@example.com',
      });

      const response = await changePassword(accessToken, {
        currentPassword: 'not my password',
        newPassword: NEW_PASSWORD,
      }).expect(HttpStatus.FORBIDDEN);

      expect(response.body.message).toBe('Current password is incorrect.');
      await login('caio@example.com', TEST_PASSWORD).expect(HttpStatus.OK);
      await refresh(refreshToken).expect(HttpStatus.OK);
    });

    it('ACC-01 deletes the account: its access token, refresh tokens and login are refused afterwards', async () => {
      const { user, accessToken, refreshToken } = await signUp(app, {
        email: 'davi@example.com',
      });

      await deleteMe(accessToken, { password: TEST_PASSWORD }).expect(
        HttpStatus.NO_CONTENT,
      );

      expect(
        await prisma.user.findUnique({ where: { id: user.id } }),
      ).toBeNull();
      expect(
        await prisma.refreshToken.count({ where: { userId: user.id } }),
      ).toBe(0);
      expect(
        await prisma.emailToken.count({ where: { userId: user.id } }),
      ).toBe(0);
      await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(HttpStatus.UNAUTHORIZED);
      await refresh(refreshToken).expect(HttpStatus.UNAUTHORIZED);
      await login('davi@example.com', TEST_PASSWORD).expect(
        HttpStatus.UNAUTHORIZED,
      );
    });

    it('ACC-01 lets the same email sign up again afterwards', async () => {
      const { accessToken } = await signUp(app, { email: 'edu@example.com' });
      await deleteMe(accessToken, { password: TEST_PASSWORD }).expect(
        HttpStatus.NO_CONTENT,
      );

      await signUp(app, { email: 'edu@example.com' });
    });

    it('ACC-02 answers 403 "Current password is incorrect." and keeps the account', async () => {
      const { user, accessToken } = await signUp(app, {
        email: 'fred@example.com',
      });

      const response = await deleteMe(accessToken, {
        password: 'not my password',
      }).expect(HttpStatus.FORBIDDEN);
      await deleteMe(accessToken, {}).expect(HttpStatus.FORBIDDEN);

      expect(response.body.message).toBe('Current password is incorrect.');
      expect(
        await prisma.user.findUnique({ where: { id: user.id } }),
      ).not.toBeNull();
      await login('fred@example.com', TEST_PASSWORD).expect(HttpStatus.OK);
    });
  });

  describe('token lifetimes', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('AUTH-15 expires the access token 15 minutes after issue', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const start = Date.now();
      const { accessToken } = await signUp(app);
      const me = () =>
        request(app.getHttpServer())
          .get('/me')
          .set('Authorization', `Bearer ${accessToken}`);

      vi.setSystemTime(start + 15 * 60_000 - 5_000);
      await me().expect(HttpStatus.OK);
      vi.setSystemTime(start + 15 * 60_000 + 5_000);
      await me().expect(HttpStatus.UNAUTHORIZED);
    });

    it('AUTH-15 expires the refresh token 30 days after issue, however often it rotates', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const start = Date.now();
      const tokens = module.get(TokenService);
      const { refreshToken } = await signUp(app);
      const day = 24 * 60 * 60_000;

      // Rotated on day 29: the successor still dies with the family on day 30.
      vi.setSystemTime(start + 29 * day);
      const rotated = await tokens.refresh(refreshToken);
      vi.setSystemTime(start + 30 * day + 5_000);

      await expect(tokens.refresh(rotated.refreshToken)).rejects.toMatchObject({
        reason: 'expired',
      });
    });

    it('AUTH-15 accepts a refresh token just before its 30 days', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const start = Date.now();
      const { refreshToken } = await signUp(app);

      vi.setSystemTime(start + 30 * 24 * 60 * 60_000 - 5_000);

      await expect(
        module.get(TokenService).refresh(refreshToken),
      ).resolves.toMatchObject({ expiresIn: 900 });
    });
  });

  describe('GET /me', () => {
    it('AUTH-14 answers 200 with the token user, unverified', async () => {
      const { user, accessToken } = await signUp(app, {
        email: 'bia@example.com',
        name: 'Bia',
      });

      const response = await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(HttpStatus.OK);

      expect(response.body).toEqual({
        id: user.id,
        email: 'bia@example.com',
        name: 'Bia',
        emailVerified: false,
        createdAt: expect.any(String),
      });
    });

    it('AUTH-13 answers 401 without a token', async () => {
      await request(app.getHttpServer())
        .get('/me')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('AUTH-13 answers 401 with a token that is not valid', async () => {
      await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', 'Bearer not-a-jwt')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('AUTH-13 answers 401 with a token signed by another key', async () => {
      // A well-formed HS256 JWT signed with some other secret.
      const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString(
        'base64url',
      );
      const payload = Buffer.from(
        JSON.stringify({
          sub: 'x',
          iss: 'fakespotify',
          aud: 'fakespotify',
          exp: 9999999999,
        }),
      ).toString('base64url');
      await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${header}.${payload}.c2lnbmF0dXJl`)
        .expect(HttpStatus.UNAUTHORIZED);
    });
  });

  describe('track routes', () => {
    it('AUTH-16 answers POST /tracks without a token with 401 and stores no file', async () => {
      await request(app.getHttpServer())
        .post('/tracks')
        .attach('audio', './test/fixtures/short.mp3', {
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.UNAUTHORIZED);

      expect(disk.keys()).toEqual([]);
    });

    // The listening route since user-library (LINK-09).
    it('AUTH-16 answers GET /tracks/:id/stream-url without a token with 401', async () => {
      await request(app.getHttpServer())
        .get('/tracks/45705b56-a47f-4869-b736-8f6626c940f8/stream-url')
        .expect(HttpStatus.UNAUTHORIZED);
    });

    it('AUTH-13 answers 401 on the track routes too', async () => {
      await request(app.getHttpServer())
        .post('/tracks')
        .set('Authorization', 'Bearer not-a-jwt')
        .expect(HttpStatus.UNAUTHORIZED);
    });
  });
});
