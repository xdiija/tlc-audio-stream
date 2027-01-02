import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import type { AuthUser } from '@src/core/entity/user.entity.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';

/** Verifies `Authorization: Bearer <jwt>` and loads its user on every request. */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly userRepository: UserRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  /** `null` for a deleted account rejects the token. */
  protected validate({ sub }: JwtClaims): Promise<AuthUser | null> | null {
    return sub ? this.userRepository.findById(sub) : null;
  }
}
