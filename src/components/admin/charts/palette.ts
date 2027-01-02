/**
 * Chart styling tokens, read from this project's real CSS custom properties
 * (src/app/globals.css) rather than Tailwind utility classes, since Recharts takes inline
 * style/stroke/fill values. `--color-border`/`--color-card`/`--color-foreground`/
 * `--color-muted-foreground` are the shadcn aliases that already flip between light and dark
 * (see globals.css's `:root`/`.dark` blocks) — there is no `--color-line`, `--color-surface` or
 * `--color-brand` token in this project.
 *
 * Per the dataviz skill's job table, every chart on this dashboard is a magnitude comparison
 * (revenue over time, orders by status, revenue by country), which calls for a single sequential
 * hue, not a categorical palette — so there is no multi-series palette to validate here.
 */
export const CHART_HUE = 'var(--color-primary)';
export const CHART_HUE_SECONDARY = 'var(--color-info)';

/** Every chart here is single-hue (magnitude, not identity), so this is just the two hues in use. */
export const CHART_SLOTS = [CHART_HUE, CHART_HUE_SECONDARY] as const;

export const AXIS_STYLE = {
  stroke: 'var(--color-border)',
  tick: { fill: 'var(--color-muted-foreground)', fontSize: 12 },
};
export const GRID_STYLE = { stroke: 'var(--color-border)', strokeDasharray: '3 3' };
export const TOOLTIP_STYLE = {
  contentStyle: {
    background: 'var(--color-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 10,
    color: 'var(--color-foreground)',
  },
  labelStyle: { color: 'var(--color-muted-foreground)' },
};
