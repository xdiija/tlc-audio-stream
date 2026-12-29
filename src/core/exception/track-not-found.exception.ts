import { DomainException } from '@src/core/exception/domain.exception.js';

/** A track that does not exist, or belongs to another user: the same answer for both (LIB-06). */
export class TrackNotFoundException extends DomainException {
  constructor() {
    super('Track not found.');
  }
}
