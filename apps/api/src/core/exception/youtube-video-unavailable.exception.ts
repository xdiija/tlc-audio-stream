import { DomainException } from '@src/core/exception/domain.exception.js';

/** The video cannot be imported: private, removed, restricted or live (STAT-03). */
export class YoutubeVideoUnavailableException extends DomainException {
  constructor(detail = 'The video is unavailable.') {
    super(detail);
  }
}
