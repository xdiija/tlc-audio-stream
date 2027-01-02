import { DomainException } from '@src/core/exception/domain.exception.js';

export class EmailAlreadyRegisteredException extends DomainException {
  constructor() {
    super('Email already registered.');
  }
}
