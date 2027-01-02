import { DomainException } from '@src/core/exception/domain.exception.js';

/** The user already has `MAX_IMPORTS_IN_PROGRESS` imports in progress (IMP-11). */
export class TooManyImportsException extends DomainException {
  static readonly MAX_IMPORTS_IN_PROGRESS = 3;

  constructor() {
    super('Too many imports in progress.');
  }
}
