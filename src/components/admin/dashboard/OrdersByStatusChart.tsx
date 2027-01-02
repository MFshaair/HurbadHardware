'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS_STYLE, CHART_HUE, GRID_STYLE, TOOLTIP_STYLE } from '@/components/admin/charts/palette';
import type { DashboardDTO } from '@/features/admin/dashboard-queries';

export function OrdersByStatusChart({ data }: { data: DashboardDTO['ordersByStatus'] }) {
  const points = data.map((d) => ({ status: d.status.replaceAll('_', ' '), count: d.count }));
  return (
    <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Orders by status</h2>
      <div className="h-64" role="img" aria-label="Bar chart of the number of orders in each order status">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} margin={{ top: 12, right: 12, bottom: 48, left: 8 }}>
            <CartesianGrid {...GRID_STYLE} vertical={false} />
            <XAxis dataKey="status" {...AXIS_STYLE} angle={-35} textAnchor="end" interval={0} height={60} />
            <YAxis
              {...AXIS_STYLE}
              allowDecimals={false}
              label={{
                value: 'Orders',
                angle: -90,
                position: 'insideLeft',
                fill: 'var(--color-muted-foreground)',
                fontSize: 12,
              }}
            />
            <Tooltip {...TOOLTIP_STYLE} />
            <Bar dataKey="count" name="Orders" fill={CHART_HUE} radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
