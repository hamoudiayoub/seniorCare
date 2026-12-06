import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp, configureRealtime } from './app.setup';
import { checkTzdata } from './common/tzdata';
import { loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  // Local convenience: real deployments inject configuration through the environment (12-factor).
  if (existsSync('.env')) process.loadEnvFile('.env');
  const env = loadEnv();
  checkTzdata(env, (message) => process.emitWarning(message, 'OutdatedTzdata'));
  const app = await NestFactory.create(AppModule.forRoot({ env }), { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app, env);
  await configureRealtime(app, env);
  await app.listen(env.PORT, '0.0.0.0');
  app.get(Logger).log(`SeniorCare ${env.APP_ROLE} listening on :${env.PORT} (${env.NODE_ENV})`);
}

void bootstrap();
