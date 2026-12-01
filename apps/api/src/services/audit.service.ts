import { Injectable, container, PgPool } from 'streetjs';

export interface AuditEntryInput {
  entityType: string;
  entityId?: string;
  action: string;
  actor?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private get pool(): PgPool | null {
    try {
      return container.resolve(PgPool);
    } catch {
      return null;
    }
  }

  async log(entry: AuditEntryInput): Promise<void> {
    const pool = this.pool;
    if (!pool) return; // gracefully skip if DB not configured

    try {
      await pool.query(
        `INSERT INTO audit_log (entity_type, entity_id, action, actor, metadata)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          entry.entityType,
          entry.entityId ?? null,
          entry.action,
          entry.actor ?? 'system',
          entry.metadata ? JSON.stringify(entry.metadata) : null,
        ],
      );
    } catch (err) {
      // Audit failures must never crash the main request
      console.error('[audit] Failed to write audit log:', err);
    }
  }
}
