import type { AuditAction } from '@prisma/client';
import { db } from '@/lib/db';
import { skipTake } from './table-params';

export interface AuditRowDTO {
  id: string;
  createdAt: string;
  actor: { id: string; name: string | null; email: string | null } | null;
  action: AuditAction;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
}

export async function listAuditLog(p: {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: AuditAction;
  page: number;
}): Promise<{ items: AuditRowDTO[]; total: number }> {
  const where = { entityType: p.entityType, entityId: p.entityId, actorId: p.actorId, action: p.action };
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(p.page),
      include: { actor: { select: { id: true, name: true, email: true } } },
    }),
    db.auditLog.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      actor: r.actor,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      before: r.before,
      after: r.after,
      ip: r.ip,
    })),
    total,
  };
}
