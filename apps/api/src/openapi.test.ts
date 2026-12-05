import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from './openapi';

describe('OpenAPI document', () => {
  const doc = buildOpenApiDocument() as {
    paths: Record<string, Record<string, { operationId: string; security?: unknown[]; requestBody?: unknown }>>;
  };

  it('has unique operation ids', () => {
    const ids = Object.values(doc.paths).flatMap((p) => Object.values(p).map((o) => o.operationId));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('marks authentication endpoints as public', () => {
    expect(doc.paths['/v1/auth/otp/request']!.post!.security).toEqual([]);
    expect(doc.paths['/v1/me']!.get!.security).toBeUndefined();
  });

  it('derives request bodies from the shared zod contracts', () => {
    const body = doc.paths['/v1/doses/{doseId}/intake']!.post!.requestBody as {
      content: { 'application/json': { schema: { required: string[] } } };
    };
    expect(body.content['application/json'].schema.required).toEqual(
      expect.arrayContaining(['clientEventId', 'action', 'occurredAt']),
    );
  });
});
