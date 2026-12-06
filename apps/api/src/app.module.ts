import {
  Global,
  Inject,
  Logger,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuditService } from './common/audit.service';
import { JwtAuthGuard } from './common/auth';
import { Clock, SystemClock } from './common/clock';
import { HttpMetricsInterceptor, Metrics, MetricsController } from './common/metrics';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { ENV, type Env } from './config/env';
import { createDatabase, DB, DB_HANDLE, runMigrations, type DatabaseHandle } from './database/database';
import { seedCatalog, seedDemo } from './database/seed';
import { AlertsController } from './modules/alerts/alerts.controller';
import { AlertsService } from './modules/alerts/alerts.service';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { OtpService } from './modules/auth/otp.service';
import { HttpSmsGateway, LogSmsGateway, SmsGateway } from './modules/auth/sms.gateway';
import { TokenService } from './modules/auth/token.service';
import { DosesController } from './modules/doses/doses.controller';
import { DosesService } from './modules/doses/doses.service';
import { HealthController } from './modules/health/health.controller';
import { OutboxService } from './modules/notifications/outbox.service';
import { ExpoPushGateway, LogPushGateway, PushGateway } from './modules/notifications/push.gateway';
import { RealtimeGateway } from './modules/realtime/realtime.gateway';
import { RealtimeService } from './modules/realtime/realtime.service';
import { AccessService } from './modules/seniors/access.service';
import { SeniorsController } from './modules/seniors/seniors.controller';
import { SeniorsService } from './modules/seniors/seniors.service';
import { TreatmentsController } from './modules/treatments/treatments.controller';
import { TreatmentsService } from './modules/treatments/treatments.service';
import { MeController, UsersService } from './modules/users/me.controller';
import { EscalationService, MaterializerService } from './modules/workers/escalation.service';
import { TzRealignService } from './modules/workers/tz-realign.service';
import { WorkerRunner } from './modules/workers/worker.runner';

export interface AppModuleOptions {
  env: Env;
  clock?: Clock;
  /** Pre-built database (tests share one in-memory PGlite per suite). */
  database?: DatabaseHandle;
}

class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(DB_HANDLE) private readonly handle: DatabaseHandle) {}
  async onApplicationShutdown(): Promise<void> {
    await this.handle.close();
  }
}

/**
 * Modular monolith root (ADR-0007). Bounded contexts live in `src/modules/*`; they depend on
 * each other only through exported services. `forRoot` makes env, clock and database injectable
 * so tests run the real module graph against an in-memory PostgreSQL (PGlite).
 */
@Global()
@Module({})
export class AppModule {
  static forRoot(options: AppModuleOptions): DynamicModule {
    const { env } = options;
    const logger = new Logger('Bootstrap');

    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            genReqId: (req) => (req as { id?: string }).id ?? 'unknown',
            autoLogging: { ignore: (req) => /\/(health|metrics)/.test(req.url ?? '') },
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.body.code',
                'req.body.phone',
                'req.body.refreshToken',
              ],
              censor: '[redacted]',
            },
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
          },
        }),
        JwtModule.register({
          secret: env.JWT_SECRET,
          signOptions: { issuer: 'seniorcare', audience: 'seniorcare-app' },
          verifyOptions: { issuer: 'seniorcare', audience: 'seniorcare-app', algorithms: ['HS256'] },
        }),
        ThrottlerModule.forRoot([{ ttl: env.THROTTLE_TTL_SECONDS * 1000, limit: env.THROTTLE_LIMIT }]),
      ],
      controllers: [
        HealthController,
        MetricsController,
        AuthController,
        MeController,
        SeniorsController,
        TreatmentsController,
        DosesController,
        AlertsController,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: Clock, useValue: options.clock ?? new SystemClock() },
        {
          provide: DB_HANDLE,
          useFactory: async () => {
            const handle = options.database ?? (await createDatabase(env));
            if (env.DB_AUTO_MIGRATE) {
              await runMigrations(handle);
              await seedCatalog(handle.db);
              logger.log(`Database migrated (${handle.driver})`);
            }
            if (env.DB_SEED_DEMO && (await seedDemo(handle.db, env.HASH_PEPPER))) {
              logger.log('Demo data seeded (caregiver +212600000001, pairing code 246810)');
            }
            return handle;
          },
        },
        { provide: DB, inject: [DB_HANDLE], useFactory: (h: DatabaseHandle) => h.db },
        DatabaseLifecycle,
        {
          provide: SmsGateway,
          useFactory: () =>
            env.SMS_PROVIDER === 'http' ? new HttpSmsGateway(env.SMS_HTTP_URL!, env.SMS_HTTP_TOKEN) : new LogSmsGateway(),
        },
        {
          provide: PushGateway,
          useFactory: () => (env.PUSH_PROVIDER === 'expo' ? new ExpoPushGateway(env.EXPO_ACCESS_TOKEN) : new LogPushGateway()),
        },
        Metrics,
        AuditService,
        AccessService,
        OutboxService,
        RealtimeService,
        AlertsService,
        DosesService,
        TreatmentsService,
        SeniorsService,
        UsersService,
        OtpService,
        TokenService,
        AuthService,
        EscalationService,
        MaterializerService,
        TzRealignService,
        WorkerRunner,
        ...(env.APP_ROLE === 'worker' ? [] : [RealtimeGateway]),
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
        { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
        ...(env.THROTTLE_ENABLED ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }] : []),
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
      exports: [ENV, Clock, DB, DB_HANDLE],
    };
  }
}
