import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import { ERROR_CODES, type ErrorCode, type ProblemDetails } from '@seniorcare/shared';
import type { Request, Response } from 'express';
import { AppError } from './errors';

const STATUS_CODES: Record<number, ErrorCode> = {
  400: ERROR_CODES.VALIDATION_FAILED,
  401: ERROR_CODES.UNAUTHENTICATED,
  403: ERROR_CODES.FORBIDDEN,
  404: ERROR_CODES.NOT_FOUND,
  409: ERROR_CODES.CONFLICT,
  429: ERROR_CODES.RATE_LIMITED,
};

export function toProblem(error: unknown, requestId?: string, instance?: string): ProblemDetails {
  if (error instanceof AppError) {
    return {
      type: `https://seniorcare.ma/problems/${error.code.toLowerCase().replace(/_/g, '-')}`,
      title: error.title,
      status: error.status,
      code: error.code,
      detail: error.message,
      ...(instance ? { instance } : {}),
      ...(requestId ? { requestId } : {}),
      ...(error.errors ? { errors: error.errors } : {}),
      ...(error.meta ? { meta: error.meta } : {}),
    };
  }
  if (error instanceof HttpException) {
    const status = error.getStatus();
    return {
      type: 'about:blank',
      title: error.message,
      status,
      code: STATUS_CODES[status] ?? ERROR_CODES.INTERNAL,
      ...(instance ? { instance } : {}),
      ...(requestId ? { requestId } : {}),
    };
  }
  return {
    type: 'about:blank',
    title: 'Internal server error',
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: ERROR_CODES.INTERNAL,
    ...(instance ? { instance } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

/** Renders every error as `application/problem+json` (RFC 9457) with a stable `code`. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();
    const requestId = (req.id as string | undefined) ?? (req.headers['x-request-id'] as string | undefined);
    const problem = toProblem(exception, requestId, req.originalUrl?.split('?')[0]);

    if (problem.status >= 500) {
      this.logger.error({ err: exception, requestId }, 'Unhandled error');
    }
    res.status(problem.status).type('application/problem+json').json(problem);
  }
}
