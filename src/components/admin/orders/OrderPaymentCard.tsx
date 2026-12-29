'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RefundDialog } from './RefundDialog';
import { adminCaptureCod, adminMarkRefundManual } from '@/features/orders/admin-actions';
import type { AdminOrderDetailDTO } from '@/features/orders/admin-detail-query';

export function OrderPaymentCard({ order, canRefund }: { order: AdminOrderDetailDTO; canRefund: boolean }) {
  const router = useRouter();
  const [refundFor, setRefundFor] = useState<{ paymentId: string; maxUsdCents: number } | null>(null);
  const [manualRef, setManualRef] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const codPayment = order.payments.find((p) => p.method === 'COD' && p.status === 'PENDING');

  const capture = () => {
    if (!window.confirm(`Mark cash as collected for ${order.orderNumber}?`)) return;
    startTransition(async () => {
      const res = await adminCaptureCod({ orderId: order.id });
      if (res.ok) {
        toast.success('COD captured');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  const markManual = (refundId: string) => {
    startTransition(async () => {
      const res = await adminMarkRefundManual({ refundId, manualReference: manualRef[refundId] ?? '' });
      if (res.ok) {
        toast.success('Manual reference recorded');
        router.refresh();
      } else {
        toast.error(res.error.message);
      }
    });
  };

  return (
    <section className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark">
      <h2 className="font-display text-lg">Payment</h2>
      <ul className="divide-y divide-hairline text-sm dark:divide-hairline-dark">
        {order.payments.map((p) => (
          <li key={p.id} className="space-y-1 py-2">
            <div className="flex items-center gap-2">
              <span className="font-medium">{p.method}</span>
              <Badge
                variant={
                  p.status === 'SUCCEEDED' ? 'default' : p.status === 'FAILED' ? 'destructive' : 'outline'
                }
              >
                {p.status}
              </Badge>
              <span className="ml-auto font-mono">
                {p.currency} {p.amountMinor} · ${(p.amountUsdCents / 100).toFixed(2)}
              </span>
            </div>
            <div className="text-xs text-ink-2 dark:text-on-dark-2">
              {p.provider} · ref <span className="font-mono">{p.providerRef ?? '—'}</span>
              {p.receiptNumber && (
                <>
                  {' '}
                  · receipt <span className="font-mono">{p.receiptNumber}</span>
                </>
              )}{' '}
              · {new Date(p.createdAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}
            </div>
            {p.failureMessage && <p className="text-xs text-danger">{p.failureMessage}</p>}
            {p.refundedUsdCents > 0 && (
              <p className="text-xs text-ink-2 dark:text-on-dark-2">
                Refunded ${(p.refundedUsdCents / 100).toFixed(2)}
              </p>
            )}
            {canRefund && p.status === 'SUCCEEDED' && p.refundedUsdCents < p.amountUsdCents && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRefundFor({ paymentId: p.id, maxUsdCents: p.amountUsdCents - p.refundedUsdCents });
                }}
              >
                Refund
              </Button>
            )}
          </li>
        ))}
      </ul>

      {codPayment && (
        <Button
          onClick={() => {
            capture();
          }}
          disabled={pending}
        >
          Capture COD
        </Button>
      )}

      {order.refunds.length > 0 && (
        <div className="space-y-2 border-t border-hairline pt-3 dark:border-hairline-dark">
          <h3 className="text-sm font-medium">Refunds</h3>
          <ul className="space-y-2 text-sm">
            {order.refunds.map((r) => (
              <li key={r.id} className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono">${(r.amountUsdCents / 100).toFixed(2)}</span>
                  <Badge variant={r.status === 'SUCCEEDED' ? 'default' : 'outline'}>{r.status}</Badge>
                  <span className="text-xs text-ink-2 dark:text-on-dark-2">
                    {r.reason} · {r.requestedBy}
                  </span>
                </div>
                {r.status === 'MANUAL' && !r.manualReference && canRefund && (
                  <div className="flex gap-2">
                    <Input
                      className="w-56"
                      placeholder="Manual reference"
                      aria-label={`Manual reference for refund ${r.id}`}
                      value={manualRef[r.id] ?? ''}
                      onChange={(e) => {
                        setManualRef((p) => ({ ...p, [r.id]: e.target.value }));
                      }}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending || !(manualRef[r.id] ?? '').trim()}
                      onClick={() => {
                        markManual(r.id);
                      }}
                    >
                      Record
                    </Button>
                  </div>
                )}
                {r.manualReference && (
                  <p className="text-xs text-ink-2 dark:text-on-dark-2">
                    Manual reference: <span className="font-mono">{r.manualReference}</span>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {refundFor && (
        <RefundDialog
          orderId={order.id}
          orderNumber={order.orderNumber}
          paymentId={refundFor.paymentId}
          maxUsdCents={refundFor.maxUsdCents}
          onClose={() => {
            setRefundFor(null);
          }}
        />
      )}
    </section>
  );
}
