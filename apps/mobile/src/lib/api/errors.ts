import type { ProblemDetails } from '@seniorcare/shared';

/** Error raised by the API client. `status === 0` means the network was unreachable. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly problem?: ProblemDetails,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static network(cause: unknown): ApiError {
    return new ApiError(0, 'NETWORK', cause instanceof Error ? cause.message : 'Network request failed');
  }

  static fromResponse(status: number, body: unknown): ApiError {
    const problem = body as Partial<ProblemDetails> | undefined;
    if (problem && typeof problem.code === 'string') {
      return new ApiError(status, problem.code, problem.detail ?? problem.title ?? problem.code, problem as ProblemDetails);
    }
    return new ApiError(status, status >= 500 ? 'INTERNAL' : 'HTTP_ERROR', `HTTP ${status}`);
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }

  /** Server-side or network failures that are worth retrying later. */
  get isTransient(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }

  meta<T = Record<string, unknown>>(): T {
    return ((this.problem as { meta?: unknown } | undefined)?.meta ?? {}) as T;
  }
}
