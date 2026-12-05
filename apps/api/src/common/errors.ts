import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode } from '@seniorcare/shared';

const TITLES: Partial<Record<ErrorCode, string>> = {
  VALIDATION_FAILED: 'The request is invalid',
  UNAUTHENTICATED: 'Authentication required',
  FORBIDDEN: 'You are not allowed to perform this action',
  NOT_FOUND: 'Resource not found',
  RATE_LIMITED: 'Too many requests',
  DOSE_ALREADY_TAKEN: 'This dose has already been taken',
  DOSE_NOT_DUE: 'This dose is not due yet',
  INTAKE_TOO_SOON: 'Another intake of this medicine was recorded too recently',
  INTAKE_BLOCKED_SAFETY: 'Intake blocked by cognitive-safety mode',
};

/** Domain/application error rendered as RFC 9457 problem details by the global filter. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message?: string,
    readonly meta?: Record<string, unknown>,
    readonly errors?: { path: string; message: string }[],
  ) {
    super(message ?? TITLES[code] ?? code);
    this.name = 'AppError';
  }

  get title(): string {
    return TITLES[this.code] ?? this.message;
  }

  static notFound(what = 'Resource'): AppError {
    return new AppError(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, `${what} not found`);
  }

  static forbidden(message?: string): AppError {
    return new AppError(HttpStatus.FORBIDDEN, ERROR_CODES.FORBIDDEN, message);
  }

  static unauthenticated(code: ErrorCode = ERROR_CODES.UNAUTHENTICATED, message?: string): AppError {
    return new AppError(HttpStatus.UNAUTHORIZED, code, message);
  }

  static conflict(code: ErrorCode, message?: string, meta?: Record<string, unknown>): AppError {
    return new AppError(HttpStatus.CONFLICT, code, message, meta);
  }

  static unprocessable(code: ErrorCode, message?: string, meta?: Record<string, unknown>): AppError {
    return new AppError(HttpStatus.UNPROCESSABLE_ENTITY, code, message, meta);
  }

  static validation(errors: { path: string; message: string }[]): AppError {
    return new AppError(
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.VALIDATION_FAILED,
      'The request is invalid',
      undefined,
      errors,
    );
  }
}
