// Load test of the 08:00 reminder peak against staging (never production).
//   k6 run -e BASE_URL=https://api.staging.seniorcare.example infra/load/k6-reminder-peak.js
// Staging runs with OTP_DEV_ECHO=true, so the demo caregiver can sign in without SMS.
// Thresholds are the SLOs of docs/02-requirements.md (NFR-03) and docs/06-operations.md.
import http from 'k6/http';
import { check } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PHONE = __ENV.PHONE || '0600000001';
const json = { headers: { 'content-type': 'application/json' } };

export const options = {
  scenarios: {
    // Caregivers opening the dashboard after the morning notification.
    dashboards: {
      executor: 'ramping-arrival-rate',
      exec: 'dashboard',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: 300,
      stages: [
        { target: 150, duration: '1m' },
        { target: 150, duration: '3m' },
        { target: 10, duration: '1m' },
      ],
    },
    // Phones coming back online and replaying their intake queue (idempotent writes under row locks).
    syncReplays: {
      executor: 'constant-arrival-rate',
      exec: 'sync',
      rate: 60,
      timeUnit: '1s',
      duration: '5m',
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: {
    'http_req_failed{expected:yes}': ['rate<0.001'],
    'http_req_duration{kind:read}': ['p(95)<300'],
    'http_req_duration{kind:write}': ['p(95)<500'],
  },
};

export function setup() {
  const otp = http
    .post(`${BASE_URL}/v1/auth/otp/request`, JSON.stringify({ phone: PHONE }), json)
    .json();
  const session = http
    .post(
      `${BASE_URL}/v1/auth/otp/verify`,
      JSON.stringify({ phone: PHONE, code: otp.devCode, device: { platform: 'web', name: 'k6' } }),
      json,
    )
    .json();
  const auth = { headers: { ...json.headers, authorization: `Bearer ${session.accessToken}` } };
  const seniors = http.get(`${BASE_URL}/v1/seniors`, auth).json();
  const seniorId = seniors[0].senior.id; // items are { senior, link, today, openAlerts }
  const now = new Date();
  const from = new Date(now.getTime() - 86_400_000).toISOString();
  const to = new Date(now.getTime() + 86_400_000).toISOString();
  const doses = http
    .get(`${BASE_URL}/v1/seniors/${seniorId}/doses?from=${from}&to=${to}`, auth)
    .json();
  // A fixed batch of events: after the first request every replay is answered from the idempotency key.
  const events = doses.slice(0, 5).map((d) => ({
    doseId: d.id,
    clientEventId: uuidv4(),
    action: 'TAKEN',
    occurredAt: d.scheduledAt,
    acknowledgeRisk: false,
    source: 'SENIOR_APP',
  }));
  return { token: session.accessToken, seniorId, from, to, events };
}

const headers = (token) => ({
  'content-type': 'application/json',
  authorization: `Bearer ${token}`,
});

export function dashboard(data) {
  const params = { headers: headers(data.token), tags: { kind: 'read', expected: 'yes' } };
  const responses = http.batch([
    ['GET', `${BASE_URL}/v1/seniors`, null, params],
    [
      'GET',
      `${BASE_URL}/v1/seniors/${data.seniorId}/doses?from=${data.from}&to=${data.to}`,
      null,
      params,
    ],
    ['GET', `${BASE_URL}/v1/alerts?seniorId=${data.seniorId}`, null, params],
  ]);
  responses.forEach((r) => check(r, { 'read 200': (res) => res.status === 200 }));
}

export function sync(data) {
  const res = http.post(`${BASE_URL}/v1/sync/intakes`, JSON.stringify({ events: data.events }), {
    headers: headers(data.token),
    tags: { kind: 'write', expected: 'yes' },
  });
  check(res, { 'sync 200': (r) => r.status === 200 });
}
