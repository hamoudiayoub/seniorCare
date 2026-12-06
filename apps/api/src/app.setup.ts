import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import helmet from 'helmet';
import type { Server, ServerOptions } from 'socket.io';
import type { Env } from './config/env';
import { requestContextMiddleware } from './common/request-context';
import { buildOpenApiDocument } from './openapi';
import { RealtimeService } from './modules/realtime/realtime.service';

/** HTTP hardening and conventions shared by `main.ts` and the e2e tests. */
export function configureApp(app: INestApplication, env: Env): void {
  // First middleware: every log line, error and audit entry carries the request id.
  app.use(requestContextMiddleware);
  // Behind the ingress: take the client IP from X-Forwarded-For (rate limits and audit logs are per
  // client, not per load balancer). The value is the number of trusted proxy hops.
  if (env.TRUST_PROXY > 0) (app as NestExpressApplication).set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  app.enableCors({
    origin: env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : env.NODE_ENV !== 'production',
    exposedHeaders: ['x-request-id'],
    maxAge: 600,
  });
  app.setGlobalPrefix('v1', { exclude: ['health/live', 'health/ready', 'metrics'] });
  app.enableShutdownHooks();

  const swagger = env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production';
  if (swagger) {
    SwaggerModule.setup('docs', app, buildOpenApiDocument() as unknown as OpenAPIObject, {
      jsonDocumentUrl: 'docs/openapi.json',
      customSiteTitle: 'SeniorCare API',
    });
  }
}

/** Socket.IO with the Redis adapter, so that events fan out across API pods. */
class RedisIoAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    private readonly adapter: ServerOptions['adapter'],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    server.adapter(this.adapter);
    return server;
  }
}

export async function configureRealtime(app: INestApplication, env: Env): Promise<void> {
  if (!env.REDIS_URL) return;
  const { createClient } = await import('redis');
  const pub = createClient({ url: env.REDIS_URL });
  const sub = pub.duplicate();
  await Promise.all([pub.connect(), sub.connect()]);

  if (env.APP_ROLE === 'worker') {
    const { Emitter } = await import('@socket.io/redis-emitter');
    app.get(RealtimeService).attachEmitter(new Emitter(pub), async () => {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    });
    return;
  }
  const { createAdapter } = await import('@socket.io/redis-adapter');
  app.useWebSocketAdapter(new RedisIoAdapter(app, createAdapter(pub, sub) as never));
}
