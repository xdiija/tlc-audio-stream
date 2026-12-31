import { DomainException } from '@src/core/exception/domain.exception.js';

/** A track that is `importing` or `failed` has no file to link to (STAT-07). */
export class TrackNotReadyException extends DomainException {
  constructor() {
    super('Track is not ready.');
  }
}
