'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { OrderStatus } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { adminTransitionOrder } from '@/features/orders/admin-actions';

const DESTRUCTIVE: OrderStatus[] = ['CANCELLED', 'REFUNDED'];

export function OrderStatusActions({
  orderId,
  orderNumber,
  status,
  allowed,
}: {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  allowed: OrderStatus[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const go = (to: OrderStatus) => {
    if (
      DESTRUCTIVE.includes(to) &&
      !window.confirm(`Move order ${orderNumber} to ${to}? This releases stock and may create a refund.`)
    )
      return;
    const note = window.prompt(`Note for the ${to} transition (optional)`) ?? undefined;
    startTransition(async () => {
      const res = await adminTransitionOrder({ orderId, to, ...(note ? { note } : {}) });
      if (res.ok) {
        toast.success(`Order moved to ${to}`);
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge className="text-sm">{status}</Badge>
      {allowed.length === 0 ? (
        <span className="text-sm text-ink-2 dark:text-on-dark-2">No transitions available from {status}</span>
      ) : (
        allowed.map((to) => (
          <Button
            key={to}
            size="sm"
            variant={DESTRUCTIVE.includes(to) ? 'outline' : 'primary'}
            className={DESTRUCTIVE.includes(to) ? 'text-danger' : undefined}
            disabled={pending}
            onClick={() => {
              go(to);
            }}
          >
            {to.replaceAll('_', ' ')}
          </Button>
        ))
      )}
    </div>
  );
}
