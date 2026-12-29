import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { randomUUID } from 'crypto';

export interface UserEntityProps extends BaseEntityProps {
  email: string;
  name: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
}

export type NewUserEntity = {
  email: string;
  name: string;
  passwordHash: string;
};

/** The signed-in user, as `@CurrentUser()` injects it. It never carries the password hash. */
export type AuthUser = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt: Date;
};

export class UserEntity extends BaseEntity {
  private email: UserEntityProps['email'];
  private name: UserEntityProps['name'];
  private passwordHash: UserEntityProps['passwordHash'];
  private emailVerifiedAt: UserEntityProps['emailVerifiedAt'];

  private constructor(data: UserEntityProps) {
    super(data);
    this.email = data.email;
    this.name = data.name;
    this.passwordHash = data.passwordHash;
    this.emailVerifiedAt = data.emailVerifiedAt;
  }

  static createNew(data: NewUserEntity, id = randomUUID()): UserEntity {
    return new UserEntity({
      id,
      email: UserEntity.normalizeEmail(data.email),
      name: data.name.trim(),
      passwordHash: data.passwordHash,
      emailVerifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  static createFrom(data: UserEntityProps): UserEntity {
    return new UserEntity({
      id: data.id,
      email: data.email,
      name: data.name,
      passwordHash: data.passwordHash,
      emailVerifiedAt: data.emailVerifiedAt,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    });
  }

  /** The form every email is stored and compared in, the same as `@nestjs/authentication`'s (AUTH-06). */
  static normalizeEmail(email: string): string {
    return email.trim().normalize('NFC').toLowerCase();
  }

  serialize(): AuthUser {
    return {
      id: this.id,
      email: this.email,
      name: this.name,
      emailVerified: this.emailVerifiedAt !== null,
      createdAt: this.createdAt,
    };
  }

  getEmail(): string {
    return this.email;
  }

  getName(): string {
    return this.name;
  }

  /** For the account service only: never serialized. */
  getPasswordHash(): string {
    return this.passwordHash;
  }

  getEmailVerifiedAt(): Date | null {
    return this.emailVerifiedAt;
  }
}
