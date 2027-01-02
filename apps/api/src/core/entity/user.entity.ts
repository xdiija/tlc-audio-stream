import {
  BaseEntity,
  type BaseEntityProps,
} from '@src/core/entity/base.entity.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';
import { randomUUID } from 'crypto';

export interface UserEntityProps extends BaseEntityProps {
  email: string;
  name: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
}

export type NewUserEntity = {
  /** Checked here: whatever the client sent. */
  email: unknown;
  name: unknown;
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class UserEntity extends BaseEntity {
  static readonly MAX_EMAIL_LENGTH = 254;
  static readonly MIN_PASSWORD_LENGTH = 8;
  static readonly MAX_PASSWORD_LENGTH = 128;
  static readonly MAX_NAME_LENGTH = 100;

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

  /** Throws `InvalidAccountException` for an email or a name outside its bounds. */
  static createNew(data: NewUserEntity, id: string = randomUUID()): UserEntity {
    return new UserEntity({
      id,
      email: UserEntity.normalizeEmail(data.email),
      name: UserEntity.checkName(data.name),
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

  /**
   * The form every email is stored and compared in: trimmed, NFC, lowercased, the same as
   * `@nestjs/authentication`'s (AUTH-06). Throws `InvalidAccountException` unless the result is
   * a valid address of at most 254 characters (AUTH-02).
   */
  static normalizeEmail(email: unknown): string {
    if (typeof email !== 'string') {
      throw new InvalidAccountException('email must be a valid email address.');
    }
    const normalized = email.trim().normalize('NFC').toLowerCase();
    if (
      normalized.length > UserEntity.MAX_EMAIL_LENGTH ||
      !EMAIL_PATTERN.test(normalized)
    ) {
      throw new InvalidAccountException(
        `email must be a valid email address of at most ${UserEntity.MAX_EMAIL_LENGTH} characters.`,
      );
    }
    return normalized;
  }

  /** Throws `InvalidAccountException` unless it is a string of 8 to 128 characters (AUTH-03). */
  static checkPassword(password: unknown): string {
    if (
      typeof password !== 'string' ||
      password.length < UserEntity.MIN_PASSWORD_LENGTH ||
      password.length > UserEntity.MAX_PASSWORD_LENGTH
    ) {
      throw new InvalidAccountException(
        `password must be a string of ${UserEntity.MIN_PASSWORD_LENGTH} to ${UserEntity.MAX_PASSWORD_LENGTH} characters.`,
      );
    }
    return password;
  }

  /** Throws `InvalidAccountException` unless it is a string of 1 to 100 characters after trim (AUTH-04). */
  private static checkName(name: unknown): string {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (trimmed === '' || trimmed.length > UserEntity.MAX_NAME_LENGTH) {
      throw new InvalidAccountException(
        `name must be a string of 1 to ${UserEntity.MAX_NAME_LENGTH} characters.`,
      );
    }
    return trimmed;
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
