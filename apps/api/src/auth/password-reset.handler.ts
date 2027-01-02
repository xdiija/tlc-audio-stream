import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  PasswordResetHandler,
  type PasswordResetAccount,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { AccountMailer } from '@src/mail/account.mailer.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';

/** Finds accounts by email, delivers reset links and codes, and stores new hashes (PWD-01..03). */
@Injectable()
export class AppPasswordResetHandler extends PasswordResetHandler {
  constructor(
    private readonly accountMailer: AccountMailer,
    private readonly userRepository: UserRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  /** Called with the email trimmed, NFC and lowercased: the form it is stored in. */
  async findUser(email: string): Promise<PasswordResetAccount | null> {
    const user = await this.userRepository.findByEmail(email);
    return user
      ? {
          id: user.getId(),
          email: user.getEmail(),
          passwordHash: user.getPasswordHash(),
        }
      : null;
  }

  send(link: PasswordResetLink): void {
    this.accountMailer.sendPasswordReset(link);
  }

  updatePassword(userId: string, passwordHash: string): Promise<void> {
    return this.userRepository.updatePasswordHash(userId, passwordHash);
  }
}
