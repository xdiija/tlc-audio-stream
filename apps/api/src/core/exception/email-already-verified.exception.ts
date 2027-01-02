import { DomainException } from '@src/core/exception/domain.exception.js';

export class EmailAlreadyVerifiedException extends DomainException {
  constructor() {
    super('Email already verified.');
  }
}
