import { DomainException } from '@src/core/exception/domain.exception.js';

/** The user already has this video importing or ready (IMP-08). */
export class TrackAlreadyImportedException extends DomainException {
  constructor() {
    super('Track already imported.');
  }
}
