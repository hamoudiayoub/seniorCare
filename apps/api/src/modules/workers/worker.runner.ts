import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Metrics } from '../../common/metrics';
import { ENV, type Env } from '../../config/env';
import { OutboxService } from '../notifications/outbox.service';
import { EscalationService, MaterializerService } from './escalation.service';

/**
 * Runs background loops in the `worker` (or `all`) role. Loops never overlap with themselves,
 * survive errors, and stop cleanly on SIGTERM (Kubernetes rolling updates).
 */
@Injectable()
export class WorkerRunner implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Worker');
  private readonly timers: NodeJS.Timeout[] = [];
  private stopping = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly escalation: EscalationService,
    private readonly materializer: MaterializerService,
    private readonly outbox: OutboxService,
    private readonly metrics: Metrics,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.APP_ROLE === 'api' || this.env.NODE_ENV === 'test') return;
    this.loop('materializer', this.env.MATERIALIZE_INTERVAL_MS, () => this.materializer.run());
    this.loop('escalation', this.env.SWEEP_INTERVAL_MS, () => this.escalation.sweep());
    this.loop('outbox', this.env.DISPATCH_INTERVAL_MS, () => this.outbox.dispatch());
    this.logger.log('Background workers started');
  }

  private loop(name: string, intervalMs: number, fn: () => Promise<unknown>): void {
    const tick = async () => {
      if (this.stopping) return;
      const end = this.metrics.jobDuration.startTimer({ job: name });
      try {
        await fn();
      } catch (err) {
        this.logger.error({ err }, `Job ${name} failed`);
      } finally {
        end();
        if (!this.stopping) this.timers.push(setTimeout(tick, intervalMs));
      }
    };
    this.timers.push(setTimeout(tick, Math.min(intervalMs, 2_000)));
  }

  onApplicationShutdown(): void {
    this.stopping = true;
    this.timers.forEach(clearTimeout);
  }
}
