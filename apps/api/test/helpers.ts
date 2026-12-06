import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AuthSession, CreateTreatmentRequest, Dose, Senior, Treatment } from '@seniorcare/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { FixedClock } from '../src/common/clock';
import { loadEnv, type Env } from '../src/config/env';
import { DB, type Database } from '../src/database/database';
import { LogSmsGateway, SmsGateway } from '../src/modules/auth/sms.gateway';
import { LogPushGateway, PushGateway } from '../src/modules/notifications/push.gateway';

/** Monday 15 June 2026, 08:00 in Casablanca (UTC+1 until Morocco returned to GMT on 2026-09-20). */
export const NOW = '2026-06-15T07:00:00.000Z';
export const TODAY = '2026-06-15';
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    APP_ROLE: 'api',
    LOG_LEVEL: 'silent',
    DB_DRIVER: 'pglite',
    DB_AUTO_MIGRATE: 'true',
    DB_SEED_DEMO: 'false',
    OTP_DEV_ECHO: 'true',
    THROTTLE_ENABLED: 'false',
    SWAGGER_ENABLED: 'true',
    JWT_SECRET: 'test-secret-test-secret-test-secret-0001',
    HASH_PEPPER: 'test-pepper-test-pepper-test-pepper-0001',
    ...overrides,
  });
}

/** Thin supertest wrapper that carries a bearer token. */
export class Client {
  constructor(
    private readonly server: unknown,
    readonly token?: string,
  ) {}

  private wrap(req: request.Test): request.Test {
    return this.token ? req.set('authorization', `Bearer ${this.token}`) : req;
  }

  get(url: string) {
    return this.wrap(request(this.server as never).get(url));
  }
  post(url: string, body?: object) {
    const req = this.wrap(request(this.server as never).post(url));
    return body ? req.send(body) : req;
  }
  patch(url: string, body: object) {
    return this.wrap(request(this.server as never).patch(url)).send(body);
  }
  put(url: string, body: object) {
    return this.wrap(request(this.server as never).put(url)).send(body);
  }
  delete(url: string) {
    return this.wrap(request(this.server as never).delete(url));
  }
}

export interface TestApp {
  app: INestApplication;
  clock: FixedClock;
  db: Database;
  push: LogPushGateway;
  sms: LogSmsGateway;
  anon: Client;
  as(token: string): Client;
  get<T>(token: abstract new (...args: never[]) => T): T;
  close(): Promise<void>;
}

export async function createTestApp(options: { now?: string; env?: Record<string, string> } = {}): Promise<TestApp> {
  const env = testEnv(options.env);
  const clock = new FixedClock(new Date(options.now ?? NOW));
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot({ env, clock })] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app, env);
  await app.init();
  const server = app.getHttpServer();

  return {
    app,
    clock,
    db: app.get<Database>(DB),
    push: app.get<LogPushGateway>(PushGateway),
    sms: app.get<LogSmsGateway>(SmsGateway),
    anon: new Client(server),
    as: (token) => new Client(server, token),
    get: (token) => app.get(token as never),
    close: () => app.close(),
  };
}

let phoneSeq = 10_000_000;
/** A fresh, valid Moroccan mobile number per call (06xxxxxxxx). */
export function nextPhone(): string {
  phoneSeq += 1;
  return `06${String(phoneSeq).padStart(8, '0')}`;
}

export interface Session {
  client: Client;
  session: AuthSession;
}

export async function signIn(
  t: TestApp,
  phone: string,
  extra: { role?: 'CAREGIVER' | 'SENIOR'; displayName?: string } = {},
): Promise<Session> {
  const otp = await t.anon.post('/v1/auth/otp/request', { phone }).expect(202);
  const res = await t.anon
    .post('/v1/auth/otp/verify', {
      phone,
      code: otp.body.devCode,
      role: extra.role ?? 'CAREGIVER',
      displayName: extra.displayName ?? 'Sarah',
      device: { platform: 'android', name: 'Pixel' },
    })
    .expect(200);
  return { client: t.as(res.body.accessToken), session: res.body };
}

export async function createSenior(caregiver: Client, body: Record<string, unknown> = {}): Promise<Senior> {
  const res = await caregiver
    .post('/v1/seniors', { displayName: 'Ahmed', relationship: 'Fille', ...body })
    .expect(201);
  return res.body as Senior;
}

export async function pairSenior(t: TestApp, caregiver: Client, seniorId: string): Promise<Session> {
  const code = await caregiver.post(`/v1/seniors/${seniorId}/pairing-codes`).expect(201);
  const res = await t.anon
    .post('/v1/auth/pair', { code: code.body.code, consent: true, device: { platform: 'android' } })
    .expect(200);
  return { client: t.as(res.body.accessToken), session: res.body };
}

export async function createTreatment(
  client: Client,
  seniorId: string,
  body: Partial<CreateTreatmentRequest> = {},
): Promise<Treatment> {
  const res = await client.post(`/v1/seniors/${seniorId}/treatments`, {
    customName: 'Metformine',
    strength: '850 mg',
    form: 'TABLET',
    doseQuantity: 1,
    doseUnit: 'comprimé',
    timesOfDay: ['08:00', '20:00'],
    startDate: TODAY,
    ...body,
  });
  if (res.status !== 201) throw new Error(`createTreatment failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Treatment;
}

/** Caregiver + managed senior (paired) + one twice-daily treatment. */
export async function careSetup(t: TestApp, seniorBody: Record<string, unknown> = {}) {
  const caregiver = await signIn(t, nextPhone());
  const senior = await createSenior(caregiver.client, seniorBody);
  const seniorDevice = await pairSenior(t, caregiver.client, senior.id);
  const treatment = await createTreatment(caregiver.client, senior.id);
  const doses = await listDoses(caregiver.client, senior.id);
  return { caregiver, senior, seniorDevice, treatment, doses };
}

export async function listDoses(client: Client, seniorId: string, from = NOW, hours = 48): Promise<Dose[]> {
  const to = new Date(new Date(from).getTime() + hours * HOUR).toISOString();
  const res = await client
    .get(`/v1/seniors/${seniorId}/doses?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
    .expect(200);
  return res.body as Dose[];
}

let eventSeq = 0;
export function eventId(): string {
  eventSeq += 1;
  return `00000000-0000-4000-8000-${String(eventSeq).padStart(12, '0')}`;
}

/** Rotates the refresh token so that the session survives a clock jump beyond the access-token TTL. */
export async function renew(t: TestApp, s: Session): Promise<void> {
  const res = await t.anon.post('/v1/auth/refresh', { refreshToken: s.session.refreshToken }).expect(200);
  s.session = { ...s.session, ...res.body };
  s.client = t.as(res.body.accessToken);
}

/** Moves the clock to `iso` and renews the given sessions. */
export async function travel(t: TestApp, iso: string, ...sessions: Session[]): Promise<void> {
  t.clock.set(iso);
  for (const s of sessions) await renew(t, s);
}
