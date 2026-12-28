import type { AuditAction } from '@prisma/client';
import { requireRole } from '@/lib/auth-rbac';
import { listAuditLog } from '@/features/admin/audit-queries';
import { parseTableParams } from '@/features/admin/table-params';
import { AuditTable } from '@/components/admin/audit/AuditTable';

export const dynamic = 'force-dynamic';

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole('MANAGER');
  const p = parseTableParams(await searchParams, {
    sortKeys: [],
    filterKeys: ['entityType', 'action', 'actorId'] as const,
  });
  const { items, total } = await listAuditLog({
    entityType: p.filters.entityType,
    action: p.filters.action as AuditAction | undefined,
    actorId: p.filters.actorId,
    entityId: p.q ?? undefined,
    page: p.page,
  });
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Audit log</h1>
      <AuditTable items={items} total={total} page={p.page} />
    </div>
  );
}
