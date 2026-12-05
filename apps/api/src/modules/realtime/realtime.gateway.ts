import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type OnGatewayConnection,
  type OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { parseAccessClaims } from '../../common/auth';
import { Clock } from '../../common/clock';
import { AccessService } from '../seniors/access.service';
import { RealtimeService, seniorRoom } from './realtime.service';

/**
 * Live updates for the caregiver dashboard (FR-52). Clients authenticate with their access token
 * in the handshake (`auth: { token }`) and are joined to the rooms of the seniors they may see.
 */
@WebSocketGateway({ namespace: '/realtime', cors: { origin: true }, transports: ['websocket'] })
export class RealtimeGateway implements OnGatewayInit<Namespace>, OnGatewayConnection<Socket> {
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly access: AccessService,
    private readonly realtime: RealtimeService,
    private readonly clock: Clock,
  ) {}

  afterInit(namespace: Namespace): void {
    this.realtime.attachNamespace(namespace);
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = (client.handshake.auth as { token?: unknown } | undefined)?.token;
      if (typeof token !== 'string') throw new Error('missing token');
      const user = parseAccessClaims(await this.jwt.verifyAsync(token, { clockTimestamp: Math.floor(this.clock.now().getTime() / 1000) }));
      if (!user) throw new Error('invalid token');
      const seniorIds = await this.access.accessibleSeniorIds(user);
      await client.join(seniorIds.map(seniorRoom));
      client.emit('ready', { seniors: seniorIds });
    } catch (err) {
      this.logger.debug(`Realtime connection refused: ${(err as Error).message}`);
      client.emit('error', { code: 'UNAUTHENTICATED' });
      client.disconnect(true);
    }
  }
}
