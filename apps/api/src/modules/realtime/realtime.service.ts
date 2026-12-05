import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { RealtimeEvent } from '@seniorcare/shared';
import type { Namespace } from 'socket.io';

export interface RealtimeEnvelope {
  seniorId: string;
  event: RealtimeEvent;
  payload: unknown;
}

interface Emitter {
  of(nsp: string): { to(room: string): { emit(event: string, payload: unknown): void } };
}

export const seniorRoom = (seniorId: string) => `senior:${seniorId}`;

/**
 * Publishes domain events to connected apps. In the API process the Socket.IO namespace emits
 * directly (and the Redis adapter fans out across pods); a worker process uses the Redis emitter.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name);
  private namespace?: Namespace;
  private emitter?: Emitter;
  private cleanup?: () => Promise<void>;

  attachNamespace(namespace: Namespace): void {
    this.namespace = namespace;
  }

  attachEmitter(emitter: Emitter, cleanup?: () => Promise<void>): void {
    this.emitter = emitter;
    this.cleanup = cleanup;
  }

  publish(events: readonly RealtimeEnvelope[]): void {
    for (const e of events) {
      try {
        if (this.namespace) this.namespace.to(seniorRoom(e.seniorId)).emit(e.event, e.payload);
        else if (this.emitter) this.emitter.of('/realtime').to(seniorRoom(e.seniorId)).emit(e.event, e.payload);
      } catch (err) {
        // Realtime is best-effort: state is durable in the DB and clients refetch on reconnect.
        this.logger.warn(`Realtime publish failed: ${(err as Error).message}`);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.cleanup?.();
  }
}
