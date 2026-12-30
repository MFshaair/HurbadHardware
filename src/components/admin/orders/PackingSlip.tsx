import type { AdminOrderDetailDTO } from '@/features/orders/admin-detail-query';

export function PackingSlip({ order, storeName }: { order: AdminOrderDetailDTO; storeName: string }) {
  const address = order.fulfilment.shippingAddress;
  return (
    <article className="mx-auto max-w-[210mm] bg-white p-8 text-black print:p-0">
      <header className="flex items-start justify-between border-b border-black/20 pb-4">
        <div>
          <h1 className="font-display text-2xl">{storeName}</h1>
          <p className="text-sm">Packing slip</p>
        </div>
        <div className="text-right text-sm">
          <p className="font-mono text-lg">{order.orderNumber}</p>
          <p>Ordered {new Date(order.createdAt).toLocaleDateString('en-KE')}</p>
          <p>Status {order.status}</p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-6 py-4 text-sm">
        <div>
          <h2 className="font-medium">Deliver to</h2>
          <p>{order.contact.name}</p>
          <p className="font-mono">{order.contact.phone}</p>
          {order.fulfilment.type === 'DELIVERY' && address && (
            <address className="not-italic">
              {Object.entries(address)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <span key={k} className="block">
                    {v}
                  </span>
                ))}
            </address>
          )}
          {order.fulfilment.type === 'PICKUP' && order.fulfilment.pickupWarehouse && (
            <p>
              Pickup at {order.fulfilment.pickupWarehouse.name} ({order.fulfilment.pickupWarehouse.city})
            </p>
          )}
        </div>
        <div>
          <h2 className="font-medium">Order</h2>
          <p>
            Country {order.country} · Currency {order.currency}
          </p>
          <p>Paid {order.paidAt ? new Date(order.paidAt).toLocaleString('en-KE') : 'not yet (COD)'}</p>
        </div>
      </section>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-black/20 text-left">
            <th className="py-2">Item</th>
            <th className="py-2">SKU</th>
            <th className="py-2">Qty</th>
            <th className="py-2">Serial numbers</th>
            <th className="py-2">Warranty</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.id} className="border-b border-black/10 align-top">
              <td className="py-2">
                {i.productName}
                <div className="text-xs opacity-70">{i.variantLabel}</div>
              </td>
              <td className="py-2 font-mono text-xs">{i.sku}</td>
              <td className="py-2">{i.quantity}</td>
              <td className="py-2 font-mono text-xs">
                {i.serialNumbers.length > 0 ? i.serialNumbers.join(', ') : '_'.repeat(24)}
              </td>
              <td className="py-2">{i.warrantyMonths} months</td>
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="mt-6 flex justify-between border-t border-black/20 pt-4 text-sm">
        <div>
          <p>Packed by ______________________</p>
          <p className="mt-4">Received by ____________________</p>
        </div>
        <div className="text-right">
          <p>Total: ${(order.totals.totalUsdCents / 100).toFixed(2)}</p>
          <p className="text-xs opacity-70">Keep this slip with the goods.</p>
        </div>
      </footer>
    </article>
  );
}
