import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  InMemorySessionStore,
} from '@nestjs/authentication';
import { PrismaEmailTokenStore } from '@src/persistence/auth-store/prisma-email-token.store.js';
import { PrismaResetCodeStore } from '@src/persistence/auth-store/prisma-reset-code.store.js';
import { PrismaRefreshTokenStore } from '@src/persistence/auth-store/prisma-refresh-token.store.js';

/**
 * Gives `@nestjs/authentication` its stores. This runs in the constructor: the module locks its
 * storage in its own `onModuleInit`, before this module's hooks run.
 */
@Injectable()
export class AuthStorageRegistrar {
  constructor(
    storage: AuthenticationStorage,
    refreshTokens: PrismaRefreshTokenStore,
    emailTokens: PrismaEmailTokenStore,
    magicLinkCodes: PrismaResetCodeStore,
  ) {
    storage.registerSource({
      refreshTokens,
      emailTokens,
      magicLinkCodes,
      // The app creates no sessions; the contract is still required in production.
      sessions: new InMemorySessionStore(),
    });
  }
}
