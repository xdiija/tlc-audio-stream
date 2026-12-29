import { Injectable } from '@nestjs/common';
import {
  PasswordHasher,
  TokenService,
  type TokenPair,
} from '@nestjs/authentication';
import { Prisma } from '@prisma/client';
import { type AuthUser, UserEntity } from '@src/core/entity/user.entity.js';
import { EmailAlreadyRegisteredException } from '@src/core/exception/email-already-registered.exception.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';

export type SignupInput = {
  email?: unknown;
  password?: unknown;
  name?: unknown;
};

@Injectable()
export class AccountService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  /**
   * Creates the account and signs it in. Every input is checked before the password is hashed.
   * Throws `InvalidAccountException` or `EmailAlreadyRegisteredException`.
   */
  async signup(
    input: SignupInput,
  ): Promise<{ user: AuthUser; tokens: TokenPair }> {
    const password = UserEntity.checkPassword(input.password);
    const checked = UserEntity.createNew({
      email: input.email,
      name: input.name,
      passwordHash: '',
    });
    if (await this.userRepository.findByEmail(checked.getEmail())) {
      throw new EmailAlreadyRegisteredException();
    }
    const user = UserEntity.createNew(
      {
        email: checked.getEmail(),
        name: checked.getName(),
        passwordHash: await this.passwordHasher.hash(password),
      },
      checked.getId(),
    );
    try {
      await this.userRepository.create(user);
    } catch (error) {
      // Two sign-ups with one email at once: the unique index decides.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new EmailAlreadyRegisteredException();
      }
      throw error;
    }
    const tokens = (await this.tokenService.issue(user.getId())) as TokenPair;
    return { user: user.serialize(), tokens };
  }
}
