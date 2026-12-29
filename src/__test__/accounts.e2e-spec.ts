import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { TokenService } from '@nestjs/authentication';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '@src/app.module.js';
import { signUp, TEST_PASSWORD } from '@src/__test__/support/auth.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import request from 'supertest';

describe('Accounts (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  let prisma: PrismaService;
  const disk = new InMemoryDisk();

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_MODULE_OPTIONS)
      .useValue({ default: MEDIA_DISK, disks: { [MEDIA_DISK]: disk } })
      .compile();
    app = module.createNestApplication();
    await app.init();
    prisma = module.get(PrismaService);
  });

  afterEach(async () => {
    await module.get(UserRepository).clear();
    disk.clear();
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
        refreshToken: expect.any(String),
        expiresIn: 900,
      });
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
        refreshToken: expect.any(String),
        expiresIn: 900,
      });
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
    const refresh = (refreshToken: unknown) =>
      request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken });
    const me = (accessToken: string) =>
      request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${accessToken}`);

    it('AUTH-10 answers 200 with a new pair and spends the token sent', async () => {
      const { user, refreshToken } = await signUp(app);

      const response = await refresh(refreshToken).expect(HttpStatus.OK);

      expect(response.body).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        expiresIn: 900,
      });
      expect(response.body.refreshToken).not.toBe(refreshToken);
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

      await refresh(first.body.refreshToken).expect(HttpStatus.UNAUTHORIZED);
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
      const phone = (await login()).body;
      const laptop = (await login()).body;

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${phone.accessToken}`)
        .send({ refreshToken: phone.refreshToken })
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
        .send({ refreshToken })
        .expect(HttpStatus.UNAUTHORIZED);
      await refresh(refreshToken).expect(HttpStatus.OK);
    });

    it('AUTH-17 keeps accepting an access token issued before the logout until it expires', async () => {
      const { accessToken, refreshToken } = await signUp(app);

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ refreshToken })
        .expect(HttpStatus.NO_CONTENT);

      await me(accessToken).expect(HttpStatus.OK);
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
        .attach('audio', './test/fixtures/sample.mp3', {
          contentType: 'audio/mpeg',
        })
        .field('title', 'Silence')
        .field('artist', 'Nobody')
        .expect(HttpStatus.UNAUTHORIZED);

      expect(disk.keys()).toEqual([]);
    });

    it('AUTH-16 answers GET /stream/:audioId without a token with 401', async () => {
      await request(app.getHttpServer())
        .get('/stream/45705b56-a47f-4869-b736-8f6626c940f8')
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
