'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { cancelMyOrder } from '@/features/orders/actions';
import type { OrderDetailDTO } from '@/features/orders';
import { Link, useRouter } from '@/lib/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export function ConfirmationActions({ order }: { order: OrderDetailDTO }) {
  const t = useTranslations('order');
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const onCancel = () => {
    setError(null);
    startTransition(async () => {
      const res = await cancelMyOrder({ orderNumber: order.orderNumber, reason });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setConfirming(false);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {error !== null && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-sm">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={`/track?order=${order.orderNumber}`}>{t('confirmation.track')}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">{t('confirmation.continue')}</Link>
        </Button>
        {order.paidAt !== null && (
          <Button asChild variant="ghost">
            <a href={order.invoiceUrl}>{t('confirmation.invoice')}</a>
          </Button>
        )}
      </div>

      {order.canCancel && !confirming && (
        <Button
          type="button"
          variant="ghost"
          className="text-destructive"
          onClick={() => {
            setConfirming(true);
          }}
        >
          {t('cancel.cta')}
        </Button>
      )}

      {confirming && (
        <div className="space-y-3 rounded-lg border p-4">
          <p className="font-medium">{t('cancel.title', { orderNumber: order.orderNumber })}</p>
          <label htmlFor="cancel-reason" className="block text-sm">
            {t('cancel.reason')}
          </label>
          <Textarea
            id="cancel-reason"
            rows={2}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
            }}
            maxLength={300}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={onCancel}
              disabled={pending || reason.trim().length < 3}
            >
              {t('cancel.confirm')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {t('cancel.keep')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
