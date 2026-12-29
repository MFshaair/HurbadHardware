import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAdminSession } from '@/lib/auth-rbac';
import { getAdminOrder } from '@/features/orders/admin-detail-query';
import { OrderStatusActions } from '@/components/admin/orders/OrderStatusActions';
import { OrderItemsCard } from '@/components/admin/orders/OrderItemsCard';
import { OrderPaymentCard } from '@/components/admin/orders/OrderPaymentCard';
import { ShipmentsCard } from '@/components/admin/orders/ShipmentsCard';
import { OrderTimelineCard } from '@/components/admin/orders/OrderTimelineCard';
import { InternalNotesCard } from '@/components/admin/orders/InternalNotesCard';
import { JsonDiff } from '@/components/admin/audit/JsonDiff';

export const dynamic = 'force-dynamic';

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  const { id } = await params;
  const order = await getAdminOrder(id, { userId: session.user.id, role: session.user.role });
  if (!order) notFound();
  const canRefund = session.user.role !== 'STAFF';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl">
          Order <span className="font-mono">{order.orderNumber}</span>
        </h1>
        <OrderStatusActions
          orderId={order.id}
          orderNumber={order.orderNumber}
          status={order.status}
          allowed={order.allowedTransitions}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <OrderItemsCard order={order} />
          <ShipmentsCard order={order} />
          <OrderTimelineCard order={order} />
          <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
            <h2 className="mb-2 font-display text-lg">Audit entries</h2>
            {order.auditEntries.length === 0 ? (
              <p className="text-sm text-ink-2 dark:text-on-dark-2">No changes recorded.</p>
            ) : (
              <ul className="space-y-3">
                {order.auditEntries.map((a) => (
                  <li key={a.id}>
                    <p className="text-xs text-ink-2 dark:text-on-dark-2">
                      {new Date(a.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })} ·{' '}
                      {a.actor?.name ?? a.actor?.email ?? 'system'} · {a.action}
                    </p>
                    <JsonDiff before={a.before} after={a.after} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className="space-y-1 rounded-lg border border-hairline bg-card p-4 text-sm dark:border-hairline-dark">
            <h2 className="font-display text-lg">Customer</h2>
            <p>{order.contact.name}</p>
            <p className="font-mono">{order.contact.phone}</p>
            {order.contact.email && <p>{order.contact.email}</p>}
            <p className="text-xs text-ink-2 dark:text-on-dark-2">
              WhatsApp opt-in: {order.contact.whatsappOptIn ? 'yes' : 'no'} · Locale {order.locale} ·{' '}
              {order.country}
            </p>
            {order.customer && (
              <Link className="text-sm underline" href={`/admin/customers/${order.customer.id}`}>
                Open customer
              </Link>
            )}
          </section>

          <section className="space-y-1 rounded-lg border border-hairline bg-card p-4 text-sm dark:border-hairline-dark">
            <h2 className="font-display text-lg">Fulfilment</h2>
            <p>{order.fulfilment.type}</p>
            {order.fulfilment.type === 'PICKUP' && order.fulfilment.pickupWarehouse && (
              <p className="text-ink-2 dark:text-on-dark-2">
                {order.fulfilment.pickupWarehouse.name} — {order.fulfilment.pickupWarehouse.city}
              </p>
            )}
            {order.fulfilment.type === 'DELIVERY' && order.fulfilment.shippingAddress && (
              <address className="text-ink-2 not-italic dark:text-on-dark-2">
                {Object.entries(order.fulfilment.shippingAddress)
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <span key={k} className="block">
                      {v}
                    </span>
                  ))}
              </address>
            )}
            {order.fulfilment.zone && (
              <p className="text-xs text-ink-2 dark:text-on-dark-2">
                Zone {order.fulfilment.zone.nameEn} · ETA {order.fulfilment.zone.etaMinDays}–
                {order.fulfilment.zone.etaMaxDays} days
              </p>
            )}
          </section>

          <OrderPaymentCard order={order} canRefund={canRefund} />
          <InternalNotesCard orderId={order.id} internalNotes={order.internalNotes} />
        </div>
      </div>
    </div>
  );
}
