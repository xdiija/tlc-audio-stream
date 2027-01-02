import { DomainException } from '@src/core/exception/domain.exception.js';

/** An email, password or name outside its bounds (AUTH-02, AUTH-03, AUTH-04). */
export class InvalidAccountException extends DomainException {}
