import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  EmailVerificationHandler,
  type EmailVerificationLink,
} from '@nestjs/authentication';
import { AccountMailer } from '@src/mail/account.mailer.js';
import { UserRepository } from '@src/persistence/repository/user.repository.js';

/** Delivers verification links and records a verified address (VER-01, VER-02). */
@Injectable()
export class AppEmailVerificationHandler extends EmailVerificationHandler {
  constructor(
    private readonly accountMailer: AccountMailer,
    private readonly userRepository: UserRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('emailVerification', this);
  }

  send(link: EmailVerificationLink): void {
    this.accountMailer.sendVerification(link);
  }

  markVerified(userId: string, email: string): Promise<boolean> {
    return this.userRepository.markVerified(userId, email);
  }
}
