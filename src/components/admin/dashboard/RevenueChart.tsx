'use client';

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AXIS_STYLE,
  CHART_HUE,
  CHART_HUE_SECONDARY,
  GRID_STYLE,
  TOOLTIP_STYLE,
} from '@/components/admin/charts/palette';
import type { DashboardDTO } from '@/features/admin/dashboard-queries';

// Two single-axis charts, not one dual-axis chart: revenue and order count are different scales
// (dataviz skill's "one axis" rule — a dual y-axis line chart invites misreading the two series
// against each other, since the axes are independently scaled).
export function RevenueChart({ data }: { data: DashboardDTO['dailySeries'] }) {
  const points = data.map((d) => ({
    date: d.date.slice(5),
    revenueUsd: d.revenueUsdCents / 100,
    orders: d.orders,
  }));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="font-display text-lg">Revenue — last 30 days</h2>
        <div
          className="h-64"
          role="img"
          aria-label="Line chart of daily revenue in US dollars over the last 30 days"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 12, right: 12, bottom: 24, left: 8 }}>
              <CartesianGrid {...GRID_STYLE} />
              <XAxis
                dataKey="date"
                {...AXIS_STYLE}
                label={{
                  value: 'Date (MM-DD, UTC)',
                  position: 'insideBottom',
                  offset: -12,
                  fill: 'var(--color-muted-foreground)',
                  fontSize: 12,
                }}
              />
              <YAxis
                {...AXIS_STYLE}
                label={{
                  value: 'Revenue (USD)',
                  angle: -90,
                  position: 'insideLeft',
                  fill: 'var(--color-muted-foreground)',
                  fontSize: 12,
                }}
              />
              <Tooltip
                {...TOOLTIP_STYLE}
                formatter={(value) => [`$${Number(value).toFixed(2)}`, 'Revenue']}
              />
              <Line
                type="monotone"
                dataKey="revenueUsd"
                name="Revenue (USD)"
                stroke={CHART_HUE}
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
        <h2 className="font-display text-lg">Orders — last 30 days</h2>
        <div
          className="h-64"
          role="img"
          aria-label="Line chart of the number of orders placed each day over the last 30 days"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 12, right: 12, bottom: 24, left: 8 }}>
              <CartesianGrid {...GRID_STYLE} />
              <XAxis
                dataKey="date"
                {...AXIS_STYLE}
                label={{
                  value: 'Date (MM-DD, UTC)',
                  position: 'insideBottom',
                  offset: -12,
                  fill: 'var(--color-muted-foreground)',
                  fontSize: 12,
                }}
              />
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
              <Line
                type="monotone"
                dataKey="orders"
                name="Orders"
                stroke={CHART_HUE_SECONDARY}
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
