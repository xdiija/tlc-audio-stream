import type { INestApplication } from '@nestjs/common';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { randomUUID } from 'crypto';
import request from 'supertest';

export const TEST_PASSWORD = 'correct horse battery';

/** Signs a new account up through the API and returns the sign-up response body. */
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
  return response.body as {
    user: { id: string; email: string; name: string; emailVerified: boolean };
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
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
