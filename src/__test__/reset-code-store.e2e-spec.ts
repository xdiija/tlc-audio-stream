import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PrismaResetCodeStore } from '@src/persistence/auth-store/prisma-reset-code.store.js';
import { PrismaService } from '@src/persistence/prisma/prisma.service.js';

// The package's own contract for a `magicLinkCodes` store (the codes of reset emails), races,
// purposes and the bound included, against Postgres. Guess limits and single use (PWD-04) rest on it.
describe('PrismaResetCodeStore (contract)', () => {
  const prisma = new PrismaService();
  const store = new PrismaResetCodeStore(prisma, 5);

  beforeAll(() => prisma.$connect());

  beforeEach(() => prisma.resetCode.deleteMany());

  afterAll(async () => {
    await prisma.resetCode.deleteMany();
    await prisma.$disconnect();
  });

  const cases = authenticationStoreContract(() => ({ magicLinkCodes: store }), {
    contracts: ['magicLinkCodes'],
    concurrent: true,
    codePurposes: true,
    maxPending: 5,
  });

  for (const contractCase of cases) {
    it(`PWD-04 magicLinkCodes contract: ${contractCase.name}`, () =>
      contractCase.run());
  }
});
