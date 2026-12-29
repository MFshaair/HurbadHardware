'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { adminSetSerials } from '@/features/orders/admin-actions';
import type { AdminOrderDetailDTO } from '@/features/orders/admin-detail-query';

type Item = AdminOrderDetailDTO['items'][number];

function SerialRow({ item }: { item: Item }) {
  const router = useRouter();
  const [serials, setSerials] = useState<string[]>(
    item.serialNumbers.length === item.quantity
      ? item.serialNumbers
      : Array.from({ length: item.quantity }, (_, i) => item.serialNumbers[i] ?? ''),
  );
  const [pending, startTransition] = useTransition();
  const save = () => {
    startTransition(async () => {
      const res = await adminSetSerials({
        orderItemId: item.id,
        serialNumbers: serials.map((s) => s.trim()).filter(Boolean),
      });
      if (res.ok) {
        toast.success(`Serials saved for ${item.sku}`);
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };
  return (
    <div className="mt-2 space-y-1">
      <span className="text-xs text-ink-2 dark:text-on-dark-2">
        Serial numbers ({item.quantity} required)
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {serials.map((s, i) => (
          <Input
            key={i}
            className="w-44 font-mono text-xs"
            aria-label={`Serial ${i + 1} for ${item.sku}`}
            value={s}
            onChange={(e) => {
              setSerials((p) => p.map((x, j) => (j === i ? e.target.value : x)));
            }}
          />
        ))}
        <Button size="sm" variant="outline" onClick={save} disabled={pending}>
          {pending ? 'Saving…' : 'Save serials'}
        </Button>
      </div>
    </div>
  );
}

export function OrderItemsCard({ order }: { order: AdminOrderDetailDTO }) {
  return (
    <section className="rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg">Items</h2>
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/orders/${order.id}/packing-slip`} target="_blank">
            Packing slip
          </Link>
        </Button>
      </div>
      <ul className="divide-y divide-hairline dark:divide-hairline-dark">
        {order.items.map((item) => (
          <li key={item.id} className="py-3">
            <div className="flex items-start gap-3">
              {item.imageUrl ? (
                <Image
                  src={item.imageUrl}
                  alt=""
                  width={48}
                  height={48}
                  className="rounded-md bg-soft object-contain dark:bg-night-3"
                />
              ) : (
                <div className="h-12 w-12 rounded-md bg-soft dark:bg-night-3" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <Link href={`/admin/products/${item.productId}`} className="font-medium underline">
                  {item.productName}
                </Link>
                <div className="text-xs text-ink-2 dark:text-on-dark-2">
                  {item.variantLabel} · <span className="font-mono">{item.sku}</span> · {item.warrantyMonths}{' '}
                  month warranty
                </div>
              </div>
              <div className="text-right text-sm">
                <div>
                  {item.quantity} × ${(item.unitPriceUsdCents / 100).toFixed(2)}
                </div>
                <div className="font-medium">${(item.lineTotalUsdCents / 100).toFixed(2)}</div>
              </div>
            </div>
            <SerialRow item={item} />
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1 border-t border-hairline pt-3 text-sm dark:border-hairline-dark">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>${(order.totals.subtotalUsdCents / 100).toFixed(2)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Discount</dt>
          <dd>−${(order.totals.discountUsdCents / 100).toFixed(2)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Loyalty</dt>
          <dd>−${(order.totals.loyaltyDiscountUsdCents / 100).toFixed(2)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Shipping</dt>
          <dd>${(order.totals.shippingUsdCents / 100).toFixed(2)}</dd>
        </div>
        <div className="flex justify-between text-ink-2 dark:text-on-dark-2">
          <dt>VAT (included)</dt>
          <dd>${(order.totals.taxUsdCents / 100).toFixed(2)}</dd>
        </div>
        <div className="flex justify-between font-display text-base">
          <dt>Total</dt>
          <dd>
            ${(order.totals.totalUsdCents / 100).toFixed(2)} · {order.currency} {order.totals.totalMinor}
          </dd>
        </div>
      </dl>
    </section>
  );
}
