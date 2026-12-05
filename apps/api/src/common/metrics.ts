import {
  type CallHandler,
  Controller,
  type ExecutionContext,
  Get,
  Header,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import { finalize, type Observable } from 'rxjs';
import { Public } from './auth';

/** Prometheus registry: RED metrics for HTTP plus business counters for SLOs and alerting. */
@Injectable()
export class Metrics {
  readonly registry = new Registry();

  readonly httpDuration = new Histogram({
    name: 'seniorcare_http_request_duration_seconds',
    help: 'HTTP request duration',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [this.registry],
  });

  readonly intakes = new Counter({
    name: 'seniorcare_intakes_total',
    help: 'Intake confirmations by outcome',
    labelNames: ['outcome', 'code'] as const,
    registers: [this.registry],
  });

  readonly escalations = new Counter({
    name: 'seniorcare_escalations_total',
    help: 'Dose escalations by kind',
    labelNames: ['kind'] as const,
    registers: [this.registry],
  });

  readonly alerts = new Counter({
    name: 'seniorcare_alerts_total',
    help: 'Caregiver alerts created by type',
    labelNames: ['type', 'severity'] as const,
    registers: [this.registry],
  });

  readonly pushes = new Counter({
    name: 'seniorcare_push_total',
    help: 'Push notification dispatch results',
    labelNames: ['result'] as const,
    registers: [this.registry],
  });

  readonly jobDuration = new Histogram({
    name: 'seniorcare_job_duration_seconds',
    help: 'Background job iteration duration',
    labelNames: ['job'] as const,
    buckets: [0.01, 0.05, 0.1, 0.5, 1, 5, 15],
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry });
  }
}

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: Metrics) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const end = this.metrics.httpDuration.startTimer();
    return next.handle().pipe(
      finalize(() => {
        const route = (req.route as { path?: string } | undefined)?.path ?? 'unmatched';
        end({ method: req.method, route, status: String(res.statusCode) });
      }),
    );
  }
}

@Controller()
export class MetricsController {
  constructor(private readonly metrics: Metrics) {}

  @Public()
  @Get('metrics')
  @Header('Cache-Control', 'no-store')
  async scrape(): Promise<string> {
    return this.metrics.registry.metrics();
  }
}
