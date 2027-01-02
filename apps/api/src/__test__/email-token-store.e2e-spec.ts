import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PrismaEmailTokenStore } from '@src/persistence/auth-store/prisma-email-token.store.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

// The package's own contract for an `emailTokens` store, races and the bound included, against
// Postgres. Single use of verification and reset links (VER-03, PWD-04) rests on it.
describe('PrismaEmailTokenStore (contract)', () => {
  const prisma = new PrismaService();
  const store = new PrismaEmailTokenStore(prisma, 5);

  beforeAll(() => prisma.$connect());

  beforeEach(() => prisma.emailToken.deleteMany());

  afterAll(async () => {
    await prisma.emailToken.deleteMany();
    await prisma.$disconnect();
  });

  const cases = authenticationStoreContract(() => ({ emailTokens: store }), {
    contracts: ['emailTokens'],
    concurrent: true,
    maxPending: 5,
  });

  for (const contractCase of cases) {
    it(`VER-03 emailTokens contract: ${contractCase.name}`, () =>
      contractCase.run());
  }
});
