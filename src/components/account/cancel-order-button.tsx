'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
// Imported directly from the `actions` module, not the `@/features/orders` barrel — see the
// comment in track-form.tsx for why a 'use client' component must bypass that barrel.
import { cancelMyOrder } from '@/features/orders/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function CancelOrderButton({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations('account.orders');
  const tErrors = useTranslations('errors');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm(): void {
    setError(null);
    startTransition(async () => {
      const res = await cancelMyOrder({ orderNumber, reason });
      if (res.ok) {
        setOpen(false);
        router.refresh();
      } else {
        setError(tErrors(res.error.code));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{t('cancel')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('cancelTitle')}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('cancelBody')}</p>
        <div className="space-y-1.5">
          <Label htmlFor="cancel-reason">{t('reason')}</Label>
          <Textarea
            id="cancel-reason"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
            }}
            maxLength={300}
            required
          />
        </div>
        {error !== null ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => {
              setOpen(false);
            }}
          >
            {t('keep')}
          </Button>
          <Button
            variant="primary"
            className="bg-danger hover:bg-danger"
            disabled={reason.trim().length < 3 || pending}
            onClick={confirm}
          >
            {t('confirmCancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
