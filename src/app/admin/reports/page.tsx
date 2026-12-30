import { requireRole } from '@/lib/auth-rbac';
import { ReportPanel } from '@/components/admin/reports/ReportPanel';

export const dynamic = 'force-dynamic';

export default async function AdminReportsPage() {
  await requireRole('MANAGER');
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Reports</h1>
      <ReportPanel />
    </div>
  );
}
