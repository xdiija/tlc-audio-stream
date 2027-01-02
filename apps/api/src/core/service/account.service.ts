import { Injectable, Logger } from '@nestjs/common';
import {
  EmailVerificationService,
  PasswordHasher,
  TokenService,
  type TokenPair,
} from '@nestjs/authentication';
import { Prisma } from '@prisma/client';
import { type AuthUser, UserEntity } from '@src/core/entity/user.entity.js';
import { EmailAlreadyVerifiedException } from '@src/core/exception/email-already-verified.exception.js';
import { EmailAlreadyRegisteredException } from '@src/core/exception/email-already-registered.exception.js';
import { InvalidAccountException } from '@src/core/exception/invalid-account.exception.js';
import { InvalidCredentialsException } from '@src/core/exception/invalid-credentials.exception.js';
import { WrongCurrentPasswordException } from '@src/core/exception/wrong-current-password.exception.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';
import { YoutubeImportService } from '@src/core/service/youtube-import.service.js';
import { MediaStorageService } from '@src/persistence/storage/media-storage.service.js';

export type LoginInput = { email?: unknown; password?: unknown };

export type SignupInput = {
  email?: unknown;
  password?: unknown;
  name?: unknown;
};

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly mediaStorageService: MediaStorageService,
    private readonly youtubeImportService: YoutubeImportService,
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
    // The handler starts the mail without awaiting it: SMTP never holds up the sign-up.
    await this.emailVerificationService.send({
      id: user.getId(),
      email: user.getEmail(),
    });
    const tokens = (await this.tokenService.issue(user.getId())) as TokenPair;
    return { user: user.serialize(), tokens };
  }

  /**
   * Signs in with email and password. An unknown email, a malformed one and a wrong password all
   * throw `InvalidCredentialsException`; the password is checked against a hash in every case,
   * so the answer time does not tell them apart.
   */
  async login(input: LoginInput): Promise<TokenPair> {
    const user = await this.findByAnyEmail(input.email);
    const password =
      typeof input.password === 'string' && input.password !== ''
        ? input.password
        : // Still hashed, so a missing password costs as much as a wrong one.
          'not-a-password';
    const valid = await this.passwordHasher.verify(
      password,
      user?.getPasswordHash(),
    );
    if (!valid || !user || password !== input.password) {
      throw new InvalidCredentialsException();
    }
    if (this.passwordHasher.needsRehash(user.getPasswordHash())) {
      await this.userRepository.updatePasswordHash(
        user.getId(),
        await this.passwordHasher.hash(password),
      );
    }
    return (await this.tokenService.issue(user.getId())) as TokenPair;
  }

  /**
   * Sets a new password and signs out every other device: all refresh tokens held before are
   * revoked, then this device gets a new pair (PWD-08). The new password is checked first.
   */
  async changePassword(
    user: AuthUser,
    input: { currentPassword?: unknown; newPassword?: unknown },
  ): Promise<TokenPair> {
    const newPassword = UserEntity.checkPassword(input.newPassword);
    await this.checkCurrentPassword(user, input.currentPassword);
    await this.userRepository.updatePasswordHash(
      user.id,
      await this.passwordHasher.hash(newPassword),
    );
    await this.tokenService.revokeAll(user.id);
    return (await this.tokenService.issue(user.id)) as TokenPair;
  }

  /** Deletes the account and everything it signed in with, once the password is confirmed (ACC-01). */
  async deleteAccount(user: AuthUser, password: unknown): Promise<void> {
    await this.checkCurrentPassword(user, password);
    await this.tokenService.revokeAll(user.id);
    const keys = await this.userRepository.delete(user.id);
    // Its imports stop; one that still finishes finds the account gone (youtube-import DEL-02).
    this.youtubeImportService.cancelForOwner(user.id);
    // The account and its tracks are gone already; files storage could not remove are logged
    // by key, and the deletion still succeeds (ACCDEL-01, ACCDEL-02).
    try {
      await this.mediaStorageService.delete(keys);
    } catch (error) {
      this.logger.error(
        `Could not delete the files of a deleted account: ${keys.join(', ')}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** Throws `WrongCurrentPasswordException` unless `password` is the account's. */
  private async checkCurrentPassword(
    user: AuthUser,
    password: unknown,
  ): Promise<void> {
    const account = await this.userRepository.findByEmail(user.email);
    const valid =
      typeof password === 'string' &&
      password !== '' &&
      (await this.passwordHasher.verify(password, account?.getPasswordHash()));
    if (!valid || !account) {
      throw new WrongCurrentPasswordException();
    }
  }

  /** Emails a new verification link; throws `EmailAlreadyVerifiedException` when there is no need. */
  async resendVerification(user: AuthUser): Promise<void> {
    if (user.emailVerified) {
      throw new EmailAlreadyVerifiedException();
    }
    await this.emailVerificationService.send(user);
  }

  /** The account of an email as typed, or `null` for no account and for a malformed email. */
  private async findByAnyEmail(email: unknown): Promise<UserEntity | null> {
    try {
      return await this.userRepository.findByEmail(
        UserEntity.normalizeEmail(email),
      );
    } catch (error) {
      if (error instanceof InvalidAccountException) {
        return null;
      }
      throw error;
    }
  }
}
