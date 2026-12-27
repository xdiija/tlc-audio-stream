import { DomainException } from '@src/core/exception/domain.exception.js';

export class AudioDurationUnreadableException extends DomainException {
  constructor() {
    super('Could not read the audio duration.');
  }
}
