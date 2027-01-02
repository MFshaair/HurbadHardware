'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS_STYLE, CHART_HUE, GRID_STYLE, TOOLTIP_STYLE } from '@/components/admin/charts/palette';
import type { DashboardDTO } from '@/features/admin/dashboard-queries';

// dataviz skill, "part-to-whole — which bar": ranked horizontal bars, one hue, largest first —
// not a donut/pie, which only supports a coarse at-a-glance read and can't be colored safely for
// more than 3 slices under all-pairs comparison. `revenueByCountry` already arrives sorted
// descending from getDashboard().
export function RevenueByCountryChart({ data }: { data: DashboardDTO['revenueByCountry'] }) {
  const points = data.map((d) => ({ country: d.country, revenueUsd: d.revenueUsdCents / 100 }));
  if (points.length === 0) {
    return (
      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="font-display text-lg">Revenue by country — last 30 days</h2>
        <p className="text-sm text-ink-2 dark:text-on-dark-2">No revenue in the last 30 days.</p>
      </section>
    );
  }
  return (
    <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Revenue by country — last 30 days (USD)</h2>
      <div
        style={{ height: Math.max(160, points.length * 44) }}
        role="img"
        aria-label="Ranked horizontal bar chart of revenue in US dollars by country over the last 30 days, largest first"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
            <CartesianGrid {...GRID_STYLE} horizontal={false} />
            <XAxis
              type="number"
              {...AXIS_STYLE}
              tickFormatter={(v: number) => `$${v.toLocaleString('en-KE')}`}
            />
            <YAxis type="category" dataKey="country" {...AXIS_STYLE} width={40} />
            <Tooltip {...TOOLTIP_STYLE} formatter={(value) => [`$${Number(value).toFixed(2)}`, 'Revenue']} />
            <Bar
              dataKey="revenueUsd"
              name="Revenue (USD)"
              fill={CHART_HUE}
              radius={[0, 4, 4, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
