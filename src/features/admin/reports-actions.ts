'use server';

import { createAction } from '@/lib/action';
import { previewReportSchema, reportRangeSchema, type ReportKey } from './reports-schemas';
import { buildReport, exportReport } from './reports';

export const adminPreviewReport = createAction({
  schema: previewReportSchema,
  auth: 'manager',
  handler: async (input) => ({ rows: (await buildReport(input.report, input)).slice(0, 50) }),
});

function exportAction(report: ReportKey) {
  return createAction({
    schema: reportRangeSchema,
    auth: 'manager',
    audit: { entityType: 'Report', action: 'EXPORT', entityId: () => report },
    handler: async (input, ctx) => {
      const result = await exportReport(report, input);
      ctx.audit.setAfter({
        report,
        dateFrom: input.dateFrom,
        dateTo: input.dateTo,
        key: result.key,
        rows: result.rows,
      });
      return result;
    },
  });
}

export const adminExportOrdersCsv = exportAction('orders');
export const adminExportSalesByProductCsv = exportAction('sales-by-product');
export const adminExportSalesByCategoryCsv = exportAction('sales-by-category');
export const adminExportPaymentBreakdownCsv = exportAction('payment-breakdown');
