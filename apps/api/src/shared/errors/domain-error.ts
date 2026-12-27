import type { ValidationDetail } from './validation-details';

export abstract class DomainError<TCode extends string> extends Error {
  protected constructor(
    readonly code: TCode,
    readonly details?: readonly ValidationDetail[],
  ) {
    super(code);
    this.name = new.target.name;
  }
}
