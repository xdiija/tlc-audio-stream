import { DomainException } from '@src/core/exception/domain.exception.js';

/** 403, not 401: a front-end would take a 401 for an expired session (PWD-09, ACC-02). */
export class WrongCurrentPasswordException extends DomainException {
  constructor() {
    super('Current password is incorrect.');
  }
}
