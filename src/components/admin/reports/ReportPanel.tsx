'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  adminExportOrdersCsv,
  adminExportPaymentBreakdownCsv,
  adminExportSalesByCategoryCsv,
  adminExportSalesByProductCsv,
  adminPreviewReport,
} from '@/features/admin/reports-actions';
import { REPORT_COLUMNS, REPORT_LABELS, type ReportKey } from '@/features/admin/reports-schemas';

const EXPORTS = {
  orders: adminExportOrdersCsv,
  'sales-by-product': adminExportSalesByProductCsv,
  'sales-by-category': adminExportSalesByCategoryCsv,
  'payment-breakdown': adminExportPaymentBreakdownCsv,
} as const;

const REPORTS = Object.keys(REPORT_LABELS) as ReportKey[];
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function ReportPanel() {
  const today = new Date();
  const monthAgo = new Date(today.getTime() - 30 * 86_400_000);
  const [report, setReport] = useState<ReportKey>('orders');
  const [from, setFrom] = useState(isoDay(monthAgo));
  const [to, setTo] = useState(isoDay(today));
  const [rows, setRows] = useState<Record<string, string | number | null>[]>([]);
  const [pending, startTransition] = useTransition();

  const range = () => ({
    dateFrom: new Date(`${from}T00:00:00.000Z`).toISOString(),
    dateTo: new Date(`${to}T23:59:59.999Z`).toISOString(),
  });

  const preview = () => {
    startTransition(async () => {
      const res = await adminPreviewReport({ report, ...range() });
      if (res.ok) {
        setRows(res.data.rows);
        if (res.data.rows.length === 0) toast.info('No data in this range');
      } else {
        toast.error(res.error.message);
      }
    });
  };

  const exportCsv = () => {
    startTransition(async () => {
      const res = await EXPORTS[report](range());
      if (!res.ok) {
        toast.error(res.error.message);
        return;
      }
      toast.success(`${res.data.rows} row(s) exported`);
      window.open(res.data.url, '_blank', 'noopener');
    });
  };

  const columns = REPORT_COLUMNS[report];

  return (
    <div className="space-y-4">
      <Tabs
        value={report}
        onValueChange={(v) => {
          setReport(v as ReportKey);
          setRows([]);
        }}
      >
        <TabsList>
          {REPORTS.map((r) => (
            <TabsTrigger key={r} value={r}>
              {REPORT_LABELS[r]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1">
          <span className="text-sm">From</span>
          <Input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
            }}
          />
        </label>
        <label className="space-y-1">
          <span className="text-sm">To</span>
          <Input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
            }}
          />
        </label>
        <Button variant="outline" onClick={preview} disabled={pending}>
          {pending ? 'Loading…' : 'Preview'}
        </Button>
        <Button onClick={exportCsv} disabled={pending}>
          Export CSV
        </Button>
      </div>
      <p className="text-xs text-ink-2 dark:text-on-dark-2">
        The export link is valid for 15 minutes. Revenue rows count orders in CONFIRMED, PROCESSING, SHIPPED,
        OUT_FOR_DELIVERY and DELIVERED.
      </p>

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-hairline bg-card dark:border-hairline-dark">
          <table className="w-full text-sm">
            <thead className="bg-soft text-left dark:bg-night-3">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className="p-2">
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-hairline dark:border-hairline-dark">
                  {columns.map((c) => (
                    <td key={c.key} className="p-2">
                      {r[c.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-2 text-xs text-ink-2 dark:text-on-dark-2">
            Showing the first {rows.length} row(s); the CSV contains the full range.
          </p>
        </div>
      )}
    </div>
  );
}
