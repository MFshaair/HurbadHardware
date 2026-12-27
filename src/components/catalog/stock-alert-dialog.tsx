'use client';

import { useState, useTransition, type SyntheticEvent } from 'react';
import { BellRing } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { subscribeStockAlert } from '@/features/stock-alerts/actions';

export function StockAlertDialog({ variantId, productName }: { variantId: string; productName: string }) {
  const t = useTranslations('stockAlert');
  const tErrors = useTranslations('errors');
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await subscribeStockAlert({
        variantId,
        phone: phone.trim() === '' ? undefined : phone.trim(),
        email: email.trim() === '' ? undefined : email.trim(),
      });
      if (result.ok) {
        toast.success(t('success'));
        setOpen(false);
        setPhone('');
        setEmail('');
      } else {
        setError(tErrors(result.error.code));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="lg">
          <BellRing className="mr-2 h-4 w-4" aria-hidden />
          {t('notifyMe')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('description', { product: productName })}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <label htmlFor="stock-alert-phone" className="text-sm font-medium">
              {t('phone')}
            </label>
            <Input
              id="stock-alert-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
              }}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="stock-alert-email" className="text-sm font-medium">
              {t('email')}
            </label>
            <Input
              id="stock-alert-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
            />
          </div>
          <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('contactHint')}</p>

          {error !== null && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setOpen(false);
              }}
            >
              {t('close')}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t('submitting') : t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
