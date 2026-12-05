import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSenior, createTestApp, nextPhone, signIn, type TestApp } from './helpers';

describe('Authentication', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  describe('health & docs', () => {
    it('exposes liveness/readiness without auth or version prefix', async () => {
      await t.anon.get('/health/live').expect(200);
      const ready = await t.anon.get('/health/ready').expect(200);
      expect(ready.body.status).toBe('ok');
    });

    it('exposes Prometheus metrics', async () => {
      const res = await t.anon.get('/metrics').expect(200);
      expect(res.text).toContain('seniorcare_http_request_duration_seconds');
    });

    it('serves an OpenAPI 3.1 document generated from the shared contracts', async () => {
      const res = await t.anon.get('/docs/openapi.json').expect(200);
      expect(res.body.openapi).toBe('3.1.0');
      expect(res.body.paths['/v1/doses/{doseId}/intake'].post.requestBody).toBeDefined();
    });

    it('propagates a request id', async () => {
      const res = await t.anon.get('/health/live').set('x-request-id', 'req-abc-12345').expect(200);
      expect(res.headers['x-request-id']).toBe('req-abc-12345');
    });
  });

  describe('OTP sign-in (caregiver)', () => {
    it('rejects a non-Moroccan mobile number with a problem+json body', async () => {
      const res = await t.anon.post('/v1/auth/otp/request', { phone: '+33612345678' }).expect(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.errors[0].path).toBe('phone');
    });

    it('sends the code by SMS and signs up a new caregiver', async () => {
      const phone = nextPhone();
      const otp = await t.anon.post('/v1/auth/otp/request', { phone }).expect(202);
      expect(otp.body.devCode).toMatch(/^\d{6}$/);
      expect(t.sms.sent.at(-1)?.text).toContain(otp.body.devCode);

      const res = await t.anon
        .post('/v1/auth/otp/verify', {
          phone,
          code: otp.body.devCode,
          displayName: 'Sarah',
          device: { platform: 'ios' },
        })
        .expect(200);
      expect(res.body.user).toMatchObject({ role: 'CAREGIVER', displayName: 'Sarah', phone: `+212${phone.slice(1)}` });
      expect(res.body.accessToken).toBeTruthy();

      const me = await t.as(res.body.accessToken).get('/v1/me').expect(200);
      expect(me.body.user.id).toBe(res.body.user.id);
      expect(me.body.senior).toBeNull();
    });

    it('counts wrong attempts and locks the challenge', async () => {
      const phone = nextPhone();
      const otp = await t.anon.post('/v1/auth/otp/request', { phone }).expect(202);
      const wrong = otp.body.devCode === '000000' ? '111111' : '000000';
      const first = await t.anon
        .post('/v1/auth/otp/verify', { phone, code: wrong, device: { platform: 'android' } })
        .expect(401);
      expect(first.body).toMatchObject({ code: 'OTP_INVALID', meta: { remainingAttempts: 4 } });
      for (let i = 0; i < 4; i++) {
        await t.anon.post('/v1/auth/otp/verify', { phone, code: wrong, device: { platform: 'android' } });
      }
      const locked = await t.anon
        .post('/v1/auth/otp/verify', { phone, code: otp.body.devCode, device: { platform: 'android' } })
        .expect(401);
      expect(locked.body.code).toBe('OTP_TOO_MANY_ATTEMPTS');
    });

    it('expires codes after 5 minutes', async () => {
      const phone = nextPhone();
      const otp = await t.anon.post('/v1/auth/otp/request', { phone }).expect(202);
      t.clock.advance(6 * 60_000);
      const res = await t.anon
        .post('/v1/auth/otp/verify', { phone, code: otp.body.devCode, device: { platform: 'android' } })
        .expect(401);
      expect(res.body.code).toBe('OTP_EXPIRED');
    });

    it('rate-limits code requests per phone number', async () => {
      const phone = nextPhone();
      for (let i = 0; i < 3; i++) await t.anon.post('/v1/auth/otp/request', { phone }).expect(202);
      const res = await t.anon.post('/v1/auth/otp/request', { phone }).expect(429);
      expect(res.body.code).toBe('RATE_LIMITED');
    });

    it('refuses to switch the role of an existing account', async () => {
      const phone = nextPhone();
      await signIn(t, phone);
      const otp = await t.anon.post('/v1/auth/otp/request', { phone }).expect(202);
      const res = await t.anon
        .post('/v1/auth/otp/verify', { phone, code: otp.body.devCode, role: 'SENIOR', device: { platform: 'android' } })
        .expect(409);
      expect(res.body.code).toBe('ROLE_MISMATCH');
    });
  });

  describe('tokens', () => {
    it('requires a bearer token on protected routes', async () => {
      const res = await t.anon.get('/v1/me').expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
      await t.as('not-a-jwt').get('/v1/me').expect(401);
    });

    it('rotates refresh tokens and detects reuse (token theft)', async () => {
      const { session } = await signIn(t, nextPhone());
      const rotated = await t.anon.post('/v1/auth/refresh', { refreshToken: session.refreshToken }).expect(200);
      expect(rotated.body.refreshToken).not.toBe(session.refreshToken);

      const reuse = await t.anon.post('/v1/auth/refresh', { refreshToken: session.refreshToken }).expect(401);
      expect(reuse.body.code).toBe('REFRESH_TOKEN_REUSED');
      // The whole family is revoked: the legitimately rotated token is dead too.
      const after = await t.anon.post('/v1/auth/refresh', { refreshToken: rotated.body.refreshToken }).expect(401);
      expect(after.body.code).toBe('REFRESH_TOKEN_INVALID');
    });

    it('expires access tokens', async () => {
      const { client } = await signIn(t, nextPhone());
      await client.get('/v1/me').expect(200);
      t.clock.advance(16 * 60_000);
      await client.get('/v1/me').expect(401);
    });

    it('logout revokes the refresh token', async () => {
      const { session } = await signIn(t, nextPhone());
      await t.anon.post('/v1/auth/logout', { refreshToken: session.refreshToken }).expect(204);
      await t.anon.post('/v1/auth/refresh', { refreshToken: session.refreshToken }).expect(401);
    });
  });

  describe('senior device pairing (password-less)', () => {
    it('binds the senior phone with a one-time code and records consent', async () => {
      const caregiver = await signIn(t, nextPhone());
      const senior = await createSenior(caregiver.client);
      expect(senior.paired).toBe(false);

      const code = await caregiver.client.post(`/v1/seniors/${senior.id}/pairing-codes`).expect(201);
      const res = await t.anon
        .post('/v1/auth/pair', { code: code.body.code, consent: true, device: { platform: 'android' } })
        .expect(200);
      expect(res.body.user).toMatchObject({ id: senior.id, role: 'SENIOR', phone: null });

      const me = await t.as(res.body.accessToken).get('/v1/me').expect(200);
      expect(me.body.senior.paired).toBe(true);
      expect(me.body.careLinks[0].consentedAt).not.toBeNull();

      // Single use.
      const again = await t.anon
        .post('/v1/auth/pair', { code: code.body.code, consent: true, device: { platform: 'android' } })
        .expect(400);
      expect(again.body.code).toBe('PAIRING_CODE_INVALID');
    });

    it('requires explicit consent', async () => {
      const res = await t.anon
        .post('/v1/auth/pair', { code: '123456', consent: false, device: { platform: 'android' } })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('rejects expired pairing codes', async () => {
      const caregiver = await signIn(t, nextPhone());
      const senior = await createSenior(caregiver.client);
      const code = await caregiver.client.post(`/v1/seniors/${senior.id}/pairing-codes`).expect(201);
      t.clock.advance(16 * 60_000);
      const res = await t.anon
        .post('/v1/auth/pair', { code: code.body.code, consent: true, device: { platform: 'android' } })
        .expect(400);
      expect(res.body.code).toBe('PAIRING_CODE_INVALID');
    });
  });
});
