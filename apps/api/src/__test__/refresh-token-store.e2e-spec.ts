import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PrismaRefreshTokenStore } from '@src/persistence/auth-store/prisma-refresh-token.store.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

// The package's own contract for a `refreshTokens` store, races included, against Postgres.
// Rotation, reuse detection and revocation (AUTH-10, AUTH-11) rest on these steps being atomic.
describe('PrismaRefreshTokenStore (contract)', () => {
  const prisma = new PrismaService();
  const store = new PrismaRefreshTokenStore(prisma);

  beforeAll(() => prisma.$connect());

  afterAll(async () => {
    await prisma.refreshToken.deleteMany();
    await prisma.revokedRefreshFamily.deleteMany();
    await prisma.$disconnect();
  });

  const cases = authenticationStoreContract(() => ({ refreshTokens: store }), {
    contracts: ['refreshTokens'],
    concurrent: true,
  });

  for (const contractCase of cases) {
    it(`AUTH-11 refreshTokens contract: ${contractCase.name}`, () =>
      contractCase.run());
  }
});
