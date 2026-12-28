import { Prisma, type AuditAction } from '@prisma/client';
import { db } from '@/lib/db';

const STRIP = new Set(['sessionVersion', 'rawInitResponse', 'providerRequestId', 'image', 'searchVector']);

function ser(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Prisma.Decimal) return v.toString();
  if (Array.isArray(v)) return v.map(ser);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) if (!STRIP.has(k)) out[k] = ser(val);
    return out;
  }
  return v;
}

export function serializeForAudit(entity: Record<string, unknown>): Record<string, unknown> {
  return ser(entity) as Record<string, unknown>;
}

export function statusChange(
  from: string | null,
  to: string,
  note?: string | null,
): { from: string | null; to: string; note: string | null } {
  return { from, to, note: note ?? null };
}

/**
 * The persistence half of createAction()'s own `audit` option (src/lib/action.ts): called via a
 * dynamic import whenever an action is configured with `audit`, only once this phase actually
 * starts setting it — no earlier phase's action ever did, so this was a dormant forward reference
 * until now, not something introduced by this task.
 */
export async function writeAuditLog(input: {
  actorId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string;
}): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      before: (input.before === undefined ? Prisma.JsonNull : ser(input.before)) as Prisma.InputJsonValue,
      after: (input.after === undefined ? Prisma.JsonNull : ser(input.after)) as Prisma.InputJsonValue,
      ip: input.ip,
    },
  });
}
