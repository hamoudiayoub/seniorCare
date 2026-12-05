import { Inject, Injectable } from '@nestjs/common';
import { DB, type Database } from '../database/database';
import { auditLogs } from '../database/schema';
import { requestContext } from './request-context';

export interface AuditEntry {
  actorId: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  seniorId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only audit trail of access to and changes of senior data (Law 09-08, FR-63).
 * Accepts a transaction so that the audit row commits atomically with the change it describes.
 */
@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async record(entry: AuditEntry, tx: Database = this.db): Promise<void> {
    await tx.insert(auditLogs).values({
      actorId: entry.actorId,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId ?? null,
      seniorId: entry.seniorId ?? null,
      requestId: requestContext.get()?.requestId ?? null,
      metadata: entry.metadata ?? {},
    });
  }
}
