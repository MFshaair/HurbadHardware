import { z } from 'zod';

export const reportRangeSchema = z
  .object({
    dateFrom: z.iso.datetime(),
    dateTo: z.iso.datetime(),
  })
  .refine((r) => new Date(r.dateFrom) < new Date(r.dateTo), {
    path: ['dateTo'],
    message: 'The end date must be after the start date',
  });
export type ReportRange = z.infer<typeof reportRangeSchema>;

export const REPORT_KEYS = ['orders', 'sales-by-product', 'sales-by-category', 'payment-breakdown'] as const;
export const previewReportSchema = reportRangeSchema.and(z.object({ report: z.enum(REPORT_KEYS) }));

export type ReportKey = (typeof REPORT_KEYS)[number];

// Kept in this schemas module, not reports.ts, so a client component (ReportPanel) can import
// these constants without pulling in reports.ts's db/getStorage imports (getStorage transitively
// imports the Anthropic SDK, which breaks the client webpack bundle — node:path is not bundleable).
export const REPORT_COLUMNS: Record<ReportKey, { key: string; header: string }[]> = {
  orders: [
    { key: 'orderNumber', header: 'Order number' },
    { key: 'createdAt', header: 'Created (UTC)' },
    { key: 'status', header: 'Status' },
    { key: 'country', header: 'Country' },
    { key: 'customer', header: 'Customer' },
    { key: 'phone', header: 'Phone' },
    { key: 'itemCount', header: 'Items' },
    { key: 'currency', header: 'Currency' },
    { key: 'totalMinor', header: 'Total (minor units)' },
    { key: 'totalUsdCents', header: 'Total (USD cents)' },
    { key: 'paymentMethod', header: 'Payment method' },
    { key: 'fulfilmentType', header: 'Fulfilment' },
  ],
  'sales-by-product': [
    { key: 'sku', header: 'SKU' },
    { key: 'productName', header: 'Product' },
    { key: 'quantity', header: 'Units sold' },
    { key: 'revenueUsdCents', header: 'Revenue (USD cents)' },
    { key: 'orders', header: 'Orders' },
  ],
  'sales-by-category': [
    { key: 'categoryPath', header: 'Category' },
    { key: 'quantity', header: 'Units sold' },
    { key: 'revenueUsdCents', header: 'Revenue (USD cents)' },
    { key: 'orders', header: 'Orders' },
  ],
  'payment-breakdown': [
    { key: 'method', header: 'Method' },
    { key: 'provider', header: 'Provider' },
    { key: 'payments', header: 'Payments' },
    { key: 'amountUsdCents', header: 'Amount (USD cents)' },
    { key: 'refundedUsdCents', header: 'Refunded (USD cents)' },
  ],
};

export const REPORT_LABELS: Record<ReportKey, string> = {
  orders: 'Orders',
  'sales-by-product': 'Sales by product',
  'sales-by-category': 'Sales by category',
  'payment-breakdown': 'Payment method breakdown',
};
