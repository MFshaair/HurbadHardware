import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer';
import type { Locale } from '@prisma/client';
import { formatMoney } from '@/lib/money';
import type { OrderAggregate } from './service';

export interface InvoiceData {
  order: OrderAggregate;
  store: { name: string; whatsapp: string; email: string };
  locale: Locale;
}

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, fontFamily: 'Helvetica', color: '#111827' },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18 },
  h1: { fontSize: 18, fontFamily: 'Helvetica-Bold' },
  muted: { color: '#6b7280' },
  section: { marginBottom: 14 },
  label: { fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  tableHead: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderColor: '#e5e7eb',
    paddingBottom: 4,
    fontFamily: 'Helvetica-Bold',
  },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#f3f4f6', paddingVertical: 5 },
  cItem: { flex: 4 },
  cQty: { flex: 1, textAlign: 'right' },
  cUnit: { flex: 2, textAlign: 'right' },
  cTotal: { flex: 2, textAlign: 'right' },
  totals: { marginTop: 10, alignSelf: 'flex-end', width: 240 },
  footer: { marginTop: 24, fontSize: 8, color: '#6b7280' },
});

const usd = (cents: number) => formatMoney({ amount: cents, currency: 'USD' }, 'en');

/** 05 §9 — every money value is shown in the order currency and in USD. */
export function InvoiceDocument({ order, store, locale }: InvoiceData) {
  const rate = Number(order.exchangeRate);
  const charge = (usdCents: number) =>
    order.currency === 'USD' ? usdCents : Math.round((usdCents / 100) * rate * 100);
  const both = (usdCents: number) =>
    order.currency === 'USD'
      ? usd(usdCents)
      : `${formatMoney({ amount: charge(usdCents), currency: order.currency }, locale)} (${usd(usdCents)})`;
  const address = (order.shippingAddress ?? null) as Record<string, string | null> | null;
  const payment = order.payments.find((p) => p.status === 'SUCCEEDED') ?? order.payments[0] ?? null;

  return (
    <Document title={`Invoice ${order.orderNumber}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.h1}>{store.name}</Text>
            <Text style={styles.muted}>{store.whatsapp}</Text>
            <Text style={styles.muted}>{store.email}</Text>
          </View>
          <View>
            <Text style={styles.h1}>Invoice</Text>
            <Text>{order.orderNumber}</Text>
            <Text style={styles.muted}>{order.createdAt.toISOString().slice(0, 10)}</Text>
            {order.paidAt !== null && (
              <Text style={styles.muted}>Paid {order.paidAt.toISOString().slice(0, 10)}</Text>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Billed to</Text>
          <Text>{order.contactName}</Text>
          <Text>{order.contactPhone}</Text>
          {order.contactEmail !== null && <Text>{order.contactEmail}</Text>}
          {order.fulfilmentType === 'PICKUP' ? (
            <Text style={styles.muted}>
              Collection: {order.warehouse.name}, {order.warehouse.city}
            </Text>
          ) : (
            address !== null && (
              <Text style={styles.muted}>
                {[address.city, address.district, address.street, address.landmark]
                  .filter(Boolean)
                  .join(', ')}
              </Text>
            )
          )}
        </View>

        <View style={styles.tableHead}>
          <Text style={styles.cItem}>Item</Text>
          <Text style={styles.cQty}>Qty</Text>
          <Text style={styles.cUnit}>Unit</Text>
          <Text style={styles.cTotal}>Total</Text>
        </View>
        {order.items.map((item) => (
          <View key={item.id} style={styles.tableRow} wrap={false}>
            <View style={styles.cItem}>
              <Text>{item.productName}</Text>
              <Text style={styles.muted}>
                {item.variantLabel} · SKU {item.sku} · {item.warrantyMonths} month warranty
              </Text>
              {item.serialNumbers.length > 0 && (
                <Text style={styles.muted}>Serials: {item.serialNumbers.join(', ')}</Text>
              )}
            </View>
            <Text style={styles.cQty}>{item.quantity}</Text>
            <Text style={styles.cUnit}>{both(item.unitPriceUsdCents)}</Text>
            <Text style={styles.cTotal}>{both(item.lineTotalUsdCents)}</Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.row}>
            <Text>Subtotal</Text>
            <Text>{both(order.subtotalUsdCents)}</Text>
          </View>
          {order.discountUsdCents > 0 && (
            <View style={styles.row}>
              <Text>Coupon discount</Text>
              <Text>−{both(order.discountUsdCents)}</Text>
            </View>
          )}
          {order.loyaltyDiscountUsdCents > 0 && (
            <View style={styles.row}>
              <Text>Points redeemed ({order.loyaltyPointsRedeemed})</Text>
              <Text>−{both(order.loyaltyDiscountUsdCents)}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Text>Delivery</Text>
            <Text>{both(order.shippingUsdCents)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.muted}>VAT included</Text>
            <Text style={styles.muted}>{both(order.taxUsdCents)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Total</Text>
            <Text style={styles.label}>
              {formatMoney({ amount: order.totalMinor, currency: order.currency }, locale)}
              {order.currency !== 'USD' ? ` (${usd(order.totalUsdCents)})` : ''}
            </Text>
          </View>
        </View>

        {payment !== null && (
          <View style={styles.section}>
            <Text style={styles.label}>Payment</Text>
            <Text>
              {payment.method} · {payment.status}
            </Text>
            {(payment.receiptNumber ?? payment.providerRef) !== null && (
              <Text style={styles.muted}>Reference: {payment.receiptNumber ?? payment.providerRef}</Text>
            )}
            {order.currency !== 'USD' && (
              <Text style={styles.muted}>
                Exchange rate at order time: 1 USD = {rate} {order.currency}
              </Text>
            )}
          </View>
        )}

        <Text style={styles.footer}>
          All products carry the manufacturer&apos;s official warranty for the period shown against each line.
          Keep this invoice as proof of purchase. Questions? Message us on WhatsApp at {store.whatsapp}.
        </Text>
      </Page>
    </Document>
  );
}

export async function renderInvoicePdf(data: InvoiceData): Promise<Buffer> {
  return renderToBuffer(<InvoiceDocument {...data} />);
}
