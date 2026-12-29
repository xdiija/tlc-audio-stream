import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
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
