import type { INestApplication } from '@nestjs/common';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { REFRESH_COOKIE } from '@src/http/rest/auth/refresh-cookie.js';
import { randomUUID } from 'crypto';
import request, { type Response } from 'supertest';

export const TEST_PASSWORD = 'correct horse battery';

/** The `Set-Cookie` line of the refresh-token cookie in a response, if any. */
export function refreshCookieHeader(response: Response): string | undefined {
  const header = response.headers['set-cookie'] as unknown as
    string[] | undefined;
  return header?.find((line) => line.startsWith(`${REFRESH_COOKIE}=`));
}

/** The refresh token a response put in its cookie, or `undefined`. */
export function refreshTokenOf(response: Response): string | undefined {
  const line = refreshCookieHeader(response);
  const value = line?.slice(REFRESH_COOKIE.length + 1).split(';')[0];
  return value ? decodeURIComponent(value) : undefined;
}

/** The `Cookie` request header that carries `token` as the refresh token. */
export function refreshCookie(token: string): string {
  return `${REFRESH_COOKIE}=${encodeURIComponent(token)}`;
}

/**
 * Signs a new account up through the API and returns the sign-up response body, with the refresh
 * token read from its cookie.
 */
export async function signUp(
  app: INestApplication,
  fields: Partial<{ email: string; password: string; name: string }> = {},
) {
  const response = await request(app.getHttpServer())
    .post('/auth/signup')
    .send({
      email: `user-${randomUUID()}@example.com`,
      password: TEST_PASSWORD,
      name: 'Test User',
      ...fields,
    })
    .expect(201);
  return {
    ...(response.body as {
      user: { id: string; email: string; name: string; emailVerified: boolean };
      accessToken: string;
      expiresIn: number;
    }),
    refreshToken: refreshTokenOf(response) as string,
  };
}

/**
 * A supertest agent that sends a new user's bearer token on every request. The user's email is
 * verified, as the track routes require (VER-05).
 */
export async function signedInAgent(app: INestApplication) {
  return (await signedInUser(app)).api;
}

/** `signedInAgent`, with the user it signs in as. */
export async function signedInUser(
  app: INestApplication,
  fields: Partial<{ email: string; password: string; name: string }> = {},
) {
  const { user, accessToken } = await signUp(app, fields);
  await app.get(UserRepository).markVerified(user.id, user.email);
  const api = request
    .agent(app.getHttpServer())
    .set('Authorization', `Bearer ${accessToken}`);
  return { api, user, accessToken };
}
