import * as c from '@seniorcare/shared';
import { z } from 'zod';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

interface RouteDoc {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  body?: z.ZodType;
  query?: z.ZodType;
  response?: z.ZodType;
  status?: number;
  public?: boolean;
  errors?: c.ErrorCode[];
}

const seniorId = { name: 'seniorId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
const tokens = z.object({ accessToken: z.string(), accessTokenExpiresAt: z.string(), refreshToken: z.string() });

/**
 * The API contract is the zod schemas of `@seniorcare/shared`; this table turns them into an
 * OpenAPI 3.1 document (JSON Schema 2020-12) so that the docs can never drift from validation.
 */
const ROUTES: RouteDoc[] = [
  { method: 'post', path: '/v1/auth/otp/request', tag: 'Auth', summary: 'Send a one-time code by SMS', body: c.otpRequestSchema, response: c.otpRequestResponseSchema, status: 202, public: true, errors: ['RATE_LIMITED'] },
  { method: 'post', path: '/v1/auth/otp/verify', tag: 'Auth', summary: 'Sign in / sign up with a one-time code', body: c.otpVerifySchema, response: c.authSessionSchema, public: true, errors: ['OTP_INVALID', 'OTP_EXPIRED', 'OTP_TOO_MANY_ATTEMPTS', 'ROLE_MISMATCH'] },
  { method: 'post', path: '/v1/auth/pair', tag: 'Auth', summary: "Bind a senior's phone with a pairing code (password-less)", body: c.pairDeviceSchema, response: c.authSessionSchema, public: true, errors: ['PAIRING_CODE_INVALID'] },
  { method: 'post', path: '/v1/auth/refresh', tag: 'Auth', summary: 'Rotate the refresh token', body: c.refreshRequestSchema, response: tokens, public: true, errors: ['REFRESH_TOKEN_INVALID', 'REFRESH_TOKEN_REUSED'] },
  { method: 'post', path: '/v1/auth/logout', tag: 'Auth', summary: 'Revoke the session', body: c.refreshRequestSchema, status: 204, public: true },

  { method: 'get', path: '/v1/me', tag: 'Me', summary: 'Current user, senior profile and care links', response: c.meResponseSchema },
  { method: 'patch', path: '/v1/me', tag: 'Me', summary: 'Update name or language', body: c.updateMeSchema, response: c.userSchema },
  { method: 'put', path: '/v1/me/push-token', tag: 'Me', summary: 'Register the device push token', body: c.pushTokenSchema, status: 204 },
  { method: 'get', path: '/v1/me/export', tag: 'Me', summary: 'Export all my data (Law 09-08 access right)' },
  { method: 'delete', path: '/v1/me', tag: 'Me', summary: 'Erase my account (Law 09-08)', status: 204 },

  { method: 'post', path: '/v1/seniors', tag: 'Seniors', summary: 'Create a managed senior profile (caregiver)', body: c.createSeniorSchema, response: c.seniorSchema, status: 201 },
  { method: 'get', path: '/v1/seniors', tag: 'Seniors', summary: "Caregiver home: linked seniors with today's progress", response: z.array(c.seniorOverviewSchema) },
  { method: 'get', path: '/v1/seniors/{seniorId}', tag: 'Seniors', summary: 'Senior profile and settings', response: c.seniorSchema },
  { method: 'patch', path: '/v1/seniors/{seniorId}/settings', tag: 'Seniors', summary: 'Reminder & safety settings', body: c.updateSeniorSettingsSchema, response: c.seniorSchema },
  { method: 'post', path: '/v1/seniors/{seniorId}/pairing-codes', tag: 'Seniors', summary: "Generate a code to pair the senior's phone", response: c.codeResponseSchema, status: 201 },
  { method: 'post', path: '/v1/seniors/{seniorId}/invitations', tag: 'Seniors', summary: 'Invite another caregiver', response: c.codeResponseSchema, status: 201 },
  { method: 'get', path: '/v1/seniors/{seniorId}/care-links', tag: 'Seniors', summary: 'Family members following the senior', response: z.array(c.careLinkSchema) },
  { method: 'post', path: '/v1/care-links/accept', tag: 'Seniors', summary: 'Accept an invitation', body: c.acceptInvitationSchema, response: c.careLinkSchema, status: 201, errors: ['INVITATION_INVALID', 'CARE_LINK_EXISTS'] },
  { method: 'delete', path: '/v1/care-links/{linkId}', tag: 'Seniors', summary: 'Revoke a care link (consent withdrawal)', status: 204 },

  { method: 'get', path: '/v1/medications', tag: 'Treatments', summary: 'Search the medication catalogue', query: c.medicationSearchQuerySchema, response: z.array(c.medicationSchema) },
  { method: 'get', path: '/v1/seniors/{seniorId}/treatments', tag: 'Treatments', summary: 'List treatments', response: z.array(c.treatmentSchema) },
  { method: 'post', path: '/v1/seniors/{seniorId}/treatments', tag: 'Treatments', summary: 'Create a treatment', body: c.createTreatmentSchema, response: c.treatmentSchema, status: 201, errors: ['SELF_MANAGEMENT_DISABLED'] },
  { method: 'patch', path: '/v1/seniors/{seniorId}/treatments/{treatmentId}', tag: 'Treatments', summary: 'Update a treatment (optimistic locking)', body: c.updateTreatmentSchema, response: c.treatmentSchema, errors: ['TREATMENT_VERSION_CONFLICT'] },
  { method: 'delete', path: '/v1/seniors/{seniorId}/treatments/{treatmentId}', tag: 'Treatments', summary: 'Archive a treatment', status: 204 },

  { method: 'get', path: '/v1/seniors/{seniorId}/plan', tag: 'Doses', summary: 'Offline plan for the senior device (treatments + doses for 72 h)', response: c.planResponseSchema },
  { method: 'get', path: '/v1/seniors/{seniorId}/doses', tag: 'Doses', summary: 'Doses in a time range', query: c.dosesQuerySchema, response: z.array(c.doseSchema) },
  { method: 'post', path: '/v1/doses/{doseId}/intake', tag: 'Doses', summary: 'Confirm or skip an intake (idempotent, double-dose guarded)', body: c.intakeRequestSchema, response: c.intakeResultSchema, errors: ['DOSE_ALREADY_TAKEN', 'INTAKE_TOO_SOON', 'INTAKE_BLOCKED_SAFETY', 'DOSE_NOT_DUE'] },
  { method: 'post', path: '/v1/doses/{doseId}/snooze', tag: 'Doses', summary: 'Remind me later', body: c.snoozeRequestSchema, response: c.doseSchema, errors: ['DOSE_NOT_PENDING'] },
  { method: 'post', path: '/v1/sync/intakes', tag: 'Doses', summary: 'Replay the offline intake queue', body: c.syncIntakesRequestSchema, response: c.syncIntakesResponseSchema },
  { method: 'get', path: '/v1/seniors/{seniorId}/adherence', tag: 'Doses', summary: 'Adherence report per day', query: c.adherenceQuerySchema, response: c.adherenceReportSchema },

  { method: 'get', path: '/v1/alerts', tag: 'Alerts', summary: 'Caregiver alerts feed', query: c.alertsQuerySchema, response: c.alertsPageSchema },
  { method: 'post', path: '/v1/alerts/{alertId}/acknowledge', tag: 'Alerts', summary: 'Acknowledge an alert', response: c.alertSchema },

  { method: 'get', path: '/health/live', tag: 'Operations', summary: 'Liveness probe', public: true },
  { method: 'get', path: '/health/ready', tag: 'Operations', summary: 'Readiness probe', public: true },
  { method: 'get', path: '/metrics', tag: 'Operations', summary: 'Prometheus metrics', public: true },
];

function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as Record<string, unknown>;
  return rest;
}

function queryParameters(schema: z.ZodType) {
  const s = jsonSchema(schema, 'input') as { properties?: Record<string, unknown>; required?: string[] };
  return Object.entries(s.properties ?? {}).map(([name, prop]) => ({
    name,
    in: 'query',
    required: s.required?.includes(name) ?? false,
    schema: prop,
  }));
}

export function buildOpenApiDocument(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of ROUTES) {
    const pathParams = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) =>
      m[1] === 'seniorId' ? seniorId : { name: m[1], in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
    );
    const status = String(r.status ?? 200);
    const responses: Record<string, unknown> = {
      [status]: r.response
        ? { description: 'Success', content: { 'application/json': { schema: jsonSchema(r.response, 'output') } } }
        : { description: 'Success' },
      default: {
        description: `Error (RFC 9457).${r.errors ? ` Domain codes: ${r.errors.join(', ')}` : ''}`,
        content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
      },
    };
    paths[r.path] ??= {};
    paths[r.path]![r.method] = {
      tags: [r.tag],
      summary: r.summary,
      operationId: `${r.method}${r.path.replace(/[{}]/g, '').replace(/\/(\w)/g, (_m, ch: string) => ch.toUpperCase()).replace(/[^\w]/g, '')}`,
      ...(r.public ? { security: [] } : {}),
      parameters: [...pathParams, ...(r.query ? queryParameters(r.query) : [])],
      ...(r.body
        ? { requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(r.body, 'input') } } } }
        : {}),
      responses,
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'SeniorCare API',
      version: '1.0.0',
      description:
        'Medication adherence platform for seniors and their family caregivers — CMR Open Lab, Silver Economy 2026. ' +
        'Errors follow RFC 9457 with a stable `code`. Mutations on doses are idempotent through `clientEventId`.',
    },
    servers: [{ url: '/' }],
    tags: ['Auth', 'Me', 'Seniors', 'Treatments', 'Doses', 'Alerts', 'Operations'].map((name) => ({ name })),
    security: [{ bearer: [] }],
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: { ProblemDetails: jsonSchema(c.problemDetailsSchema, 'output') },
    },
    paths,
  };
}
