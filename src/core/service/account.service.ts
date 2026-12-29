import { Injectable } from '@nestjs/common';
import {
  PasswordHasher,
  TokenService,
  type TokenPair,
} from '@nestjs/authentication';
import { type AuthUser, UserEntity } from '@src/core/entity/user.entity.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';

export type SignupInput = { email: string; password: string; name: string };

@Injectable()
export class AccountService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  /** Creates the account and signs it in. */
  async signup(
    input: SignupInput,
  ): Promise<{ user: AuthUser; tokens: TokenPair }> {
    const user = UserEntity.createNew({
      email: input.email,
      name: input.name,
      passwordHash: await this.passwordHasher.hash(input.password),
    });
    await this.userRepository.create(user);
    const tokens = (await this.tokenService.issue(user.getId())) as TokenPair;
    return { user: user.serialize(), tokens };
  }
}
