import { HttpStatus } from '@nestjs/common';

// Every error the app can act on. The app picks its wording from `code`
// and never shows `message` to the user (docs/API.md, "Errors").
export const ERROR_STATUS = {
  VALIDATION_FAILED: HttpStatus.BAD_REQUEST,
  NOT_SIGNED_IN: HttpStatus.UNAUTHORIZED,
  WRONG_CREDENTIALS: HttpStatus.UNAUTHORIZED,
  SESSION_EXPIRED: HttpStatus.UNAUTHORIZED,
  INVALID_SIGNATURE: HttpStatus.UNAUTHORIZED,
  EMAIL_NOT_CONFIRMED: HttpStatus.FORBIDDEN,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  CARD_ALREADY_LINKED: HttpStatus.CONFLICT,
  TRIP_ALREADY_OPEN: HttpStatus.CONFLICT,
  NO_OPEN_TRIP: HttpStatus.CONFLICT,
  IDEMPOTENCY_KEY_REUSED: HttpStatus.CONFLICT,
  BALANCE_TOO_LOW: HttpStatus.UNPROCESSABLE_ENTITY,
  CARD_BLOCKED: HttpStatus.UNPROCESSABLE_ENTITY,
  SAME_STATION: HttpStatus.UNPROCESSABLE_ENTITY,
  NO_ROUTE_FOUND: HttpStatus.UNPROCESSABLE_ENTITY,
  CODE_INVALID: HttpStatus.UNPROCESSABLE_ENTITY,
  SIMULATOR_DISABLED: HttpStatus.NOT_FOUND,
  TOO_MANY_REQUESTS: HttpStatus.TOO_MANY_REQUESTS,
  OPERATOR_OFFLINE: HttpStatus.SERVICE_UNAVAILABLE,
  INTERNAL_ERROR: HttpStatus.INTERNAL_SERVER_ERROR,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields: Record<string, string[]> = {},
  ) {
    super(message);
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }
}
