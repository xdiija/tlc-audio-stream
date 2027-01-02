import { DomainException } from '@src/core/exception/domain.exception.js';

/** The same answer for an unknown email and a wrong password (AUTH-09). */
export class InvalidCredentialsException extends DomainException {
  constructor() {
    super('Invalid email or password.');
  }
}
