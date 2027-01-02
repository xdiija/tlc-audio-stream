import { DomainException } from '@src/core/exception/domain.exception.js';

/** The track's owner no longer exists: the account was deleted while its upload ran (OWN-03). */
export class OwnerNotFoundException extends DomainException {
  constructor() {
    super('The account no longer exists.');
  }
}
