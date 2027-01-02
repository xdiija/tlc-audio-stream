import { DomainException } from '@src/core/exception/domain.exception.js';

/** A `url` that names no single YouTube video (IMP-06). */
export class InvalidYoutubeUrlException extends DomainException {
  constructor() {
    super('Invalid YouTube URL.');
  }
}
