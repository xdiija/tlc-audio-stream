import { HttpStatus, INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { Test, TestingModule } from '@nestjs/testing';
import { getStorageToken } from '@nestjs/throttler';
import { AppModule } from '@src/app.module.js';
import {
  refreshCookie,
  refreshCookieHeader,
  refreshTokenOf,
  signUp,
  TEST_PASSWORD,
} from '@src/__test__/support/auth.js';
import { ResettableThrottlerStorage } from '@src/__test__/support/throttler.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { MEDIA_DISK } from '@src/persistence/storage/storage.config.js';
import { REFRESH_COOKIE } from '@src/http/rest/auth/refresh-cookie.js';
import request, { type Response } from 'supertest';

const THIRTY_DAYS_S = 30 * 24 * 60 * 60;

/** The attributes of a `Set-Cookie` line, lowercased names, `true` for a bare flag. */
function attributesOf(line: string): Record<string, string | true> {
  const [, ...parts] = line.split(';').map((part) => part.trim());
  return Object.fromEntries(
    parts.map((part) => {
      const index = part.indexOf('=');
      return index < 0
        ? [part.toLowerCase(), true]
        : [part.slice(0, index).toLowerCase(), part.slice(index + 1)];
    }),
  );
}

describe('Refresh-token cookie (e2e)', () => {
  let module: TestingModule;
  let app: INestApplication;
  const throttlerStorage = new ResettableThrottlerStorage();

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] })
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
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    throttlerStorage.reset();
    await module.get(UserRepository).clear();
  });

  afterAll(async () => {
    await module.close();
  });

  const server = () => app.getHttpServer();
  const login = (email: string, password = TEST_PASSWORD) =>
    request(server()).post('/auth/login').send({ email, password });

  /** COOK-01: the cookie's attributes, a lifetime of the family's 30 days, and a body without it. */
  function expectRefreshCookie(response: Response) {
    const line = refreshCookieHeader(response);
    expect(line).toBeDefined();
    expect(refreshTokenOf(response)).toMatch(/.{16,}/);
    const attributes = attributesOf(line as string);
    expect(attributes).toMatchObject({
      httponly: true,
      secure: true,
      samesite: 'Strict',
      path: '/',
    });
    expect(attributes.domain).toBeUndefined();
    const maxAge = Number(attributes['max-age']);
    expect(maxAge).toBeGreaterThan(THIRTY_DAYS_S - 60);
    expect(maxAge).toBeLessThanOrEqual(THIRTY_DAYS_S);
    expect(response.body).not.toHaveProperty('refreshToken');
    expect(response.body).toMatchObject({
      accessToken: expect.any(String),
      expiresIn: 900,
    });
  }

  it('COOK-01 sets the refresh token in an HttpOnly, Secure, SameSite=Strict cookie on signup', async () => {
    const response = await request(server())
      .post('/auth/signup')
      .send({ email: 'c1@example.com', password: TEST_PASSWORD, name: 'C' })
      .expect(HttpStatus.CREATED);

    expectRefreshCookie(response);
  });

  it('COOK-01 sets the cookie on login', async () => {
    await signUp(app, { email: 'c2@example.com' });

    const response = await login('c2@example.com').expect(HttpStatus.OK);

    expectRefreshCookie(response);
  });

  it('COOK-01 sets a rotated cookie on refresh', async () => {
    const { refreshToken } = await signUp(app);

    const response = await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.OK);

    expectRefreshCookie(response);
    expect(refreshTokenOf(response)).not.toBe(refreshToken);
  });

  it('COOK-01 sets the cookie on PUT /me/password', async () => {
    const { accessToken } = await signUp(app);

    const response = await request(server())
      .put('/me/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: TEST_PASSWORD,
        newPassword: 'a brand new password',
      })
      .expect(HttpStatus.OK);

    expectRefreshCookie(response);
  });

  it('COOK-01 gives the cookie the family’s remaining lifetime after a rotation', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
      const { refreshToken } = await signUp(app);
      vi.setSystemTime(new Date('2026-12-11T00:00:00Z'));

      const response = await request(server())
        .post('/auth/refresh')
        .set('Cookie', refreshCookie(refreshToken))
        .expect(HttpStatus.OK);

      const maxAge = Number(
        attributesOf(refreshCookieHeader(response) as string)['max-age'],
      );
      expect(maxAge).toBeGreaterThan(20 * 24 * 60 * 60 - 60);
      expect(maxAge).toBeLessThanOrEqual(20 * 24 * 60 * 60);
    } finally {
      vi.useRealTimers();
    }
  });

  it('COOK-03 reads the refresh token only from the cookie and ignores one in the body', async () => {
    const { refreshToken } = await signUp(app);
    const other = await signUp(app);

    // The body names another sign-in's token: the cookie's is the one spent.
    const response = await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .send({ refreshToken: other.refreshToken })
      .expect(HttpStatus.OK);

    expect(refreshTokenOf(response)).not.toBe(refreshToken);
    await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(other.refreshToken))
      .expect(HttpStatus.OK);
  });

  it('COOK-03 answers 401 when the cookie is missing, even with a valid token in the body', async () => {
    const { refreshToken } = await signUp(app);

    await request(server())
      .post('/auth/refresh')
      .send({ refreshToken })
      .expect(HttpStatus.UNAUTHORIZED);
    // The body's token was not spent.
    await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.OK);
  });

  /** COOK-04..06: the response tells the browser to drop the cookie. */
  function expectCookieExpired(response: Response) {
    const line = refreshCookieHeader(response);
    expect(line).toBeDefined();
    expect(refreshTokenOf(response)).toBeUndefined();
    expect(attributesOf(line as string)).toMatchObject({
      'max-age': '0',
      httponly: true,
      secure: true,
      samesite: 'Strict',
      path: '/',
    });
  }

  it('COOK-02 never returns the refresh token in a body or in a header other than Set-Cookie', async () => {
    const signup = await request(server())
      .post('/auth/signup')
      .send({ email: 'c02@example.com', password: TEST_PASSWORD, name: 'C' })
      .expect(HttpStatus.CREATED);
    const loginResponse = await login('c02@example.com').expect(HttpStatus.OK);
    const refreshed = await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshTokenOf(loginResponse) as string))
      .expect(HttpStatus.OK);
    const changed = await request(server())
      .put('/me/password')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .send({
        currentPassword: TEST_PASSWORD,
        newPassword: 'a brand new password',
      })
      .expect(HttpStatus.OK);

    for (const response of [signup, loginResponse, refreshed, changed]) {
      const token = refreshTokenOf(response) as string;
      expect(token).toEqual(expect.any(String));
      expect(response.body).not.toHaveProperty('refreshToken');
      expect(response.text).not.toContain(token);
      for (const [name, value] of Object.entries(response.headers)) {
        if (name === 'set-cookie') continue;
        expect(String(value), name).not.toContain(token);
      }
    }
  });

  it("COOK-04 logout revokes the cookie's token, answers 204 and expires the cookie", async () => {
    const { accessToken, refreshToken } = await signUp(app);

    const response = await request(server())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.NO_CONTENT);

    expectCookieExpired(response);
    await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.UNAUTHORIZED);
  });

  it('COOK-05 answers 401 to a spent token and expires the cookie', async () => {
    const { refreshToken } = await signUp(app);
    await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.OK);

    const response = await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.UNAUTHORIZED);

    expectCookieExpired(response);
  });

  it('COOK-05 answers 401 to a revoked token and expires the cookie', async () => {
    const { accessToken, refreshToken } = await signUp(app);
    await request(server())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.NO_CONTENT);

    const response = await request(server())
      .post('/auth/refresh')
      .set('Cookie', refreshCookie(refreshToken))
      .expect(HttpStatus.UNAUTHORIZED);

    expectCookieExpired(response);
  });

  it('COOK-05 answers 401 to an expired token and expires the cookie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
      const { refreshToken } = await signUp(app);
      vi.setSystemTime(new Date('2026-12-02T00:00:00Z'));

      const response = await request(server())
        .post('/auth/refresh')
        .set('Cookie', refreshCookie(refreshToken))
        .expect(HttpStatus.UNAUTHORIZED);

      expectCookieExpired(response);
    } finally {
      vi.useRealTimers();
    }
  });

  it('COOK-05 answers 401 to a cookie that is not valid percent-encoding and expires it', async () => {
    // No token the API issues looks like this: it is an unknown token, not a server error.
    const response = await request(server())
      .post('/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE}=%E0%A4%A`)
      .expect(HttpStatus.UNAUTHORIZED);

    expectCookieExpired(response);
  });

  it('COOK-04 logout with a cookie that is not valid percent-encoding answers 204 and expires it', async () => {
    const { accessToken } = await signUp(app);

    const response = await request(server())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', `${REFRESH_COOKIE}=%zz`)
      .expect(HttpStatus.NO_CONTENT);

    expectCookieExpired(response);
  });

  it('COOK-06 deleting the account expires the cookie', async () => {
    const { accessToken } = await signUp(app);

    const response = await request(server())
      .delete('/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ password: TEST_PASSWORD })
      .expect(HttpStatus.NO_CONTENT);

    expectCookieExpired(response);
  });
});
