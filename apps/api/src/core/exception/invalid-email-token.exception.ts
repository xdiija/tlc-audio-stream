import { DomainException } from '@src/core/exception/domain.exception.js';

/** An emailed token or code that is unknown, used or expired (VER-03, PWD-04). */
export class InvalidEmailTokenException extends DomainException {
  constructor() {
    super('Invalid or expired token.');
  }
}
