import { getAdminSession } from '@/lib/auth-rbac';
import { getDashboard } from '@/features/admin/dashboard-queries';
import { KpiTiles } from '@/components/admin/dashboard/KpiTiles';
import { RevenueChart } from '@/components/admin/dashboard/RevenueChart';
import { OrdersByStatusChart } from '@/components/admin/dashboard/OrdersByStatusChart';
import { RevenueByCountryChart } from '@/components/admin/dashboard/RevenueByCountryChart';
import { DashboardLists } from '@/components/admin/dashboard/DashboardLists';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  await getAdminSession();
  const data = await getDashboard();
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Dashboard</h1>
      <KpiTiles kpis={data.kpis} />
      <RevenueChart data={data.dailySeries} />
      <div className="grid gap-4 lg:grid-cols-2">
        <OrdersByStatusChart data={data.ordersByStatus} />
        <RevenueByCountryChart data={data.revenueByCountry} />
      </div>
      <DashboardLists data={data} />
    </div>
  );
}
