import type { INestApplication } from '@nestjs/common';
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

/** A supertest agent that sends a new user's bearer token on every request. */
export async function signedInAgent(app: INestApplication) {
  const { accessToken } = await signUp(app);
  return request
    .agent(app.getHttpServer())
    .set('Authorization', `Bearer ${accessToken}`);
}
