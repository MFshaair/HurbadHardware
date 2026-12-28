'use client';

import { useState, useTransition } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { requestAccountDeletion } from '@/features/users/actions';
import { signOutAction } from '@/features/auth/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const CONFIRM_WORD = 'DELETE';

/** `scrubAt` is pre-computed server-side (DELETION_GRACE_DAYS + deletionRequestedAt) so this
 * client component never needs to import users/service.ts, which pulls in node:crypto. */
export function DeleteAccountDialog({ scrubAt }: { scrubAt: string | null }) {
  const t = useTranslations('account.delete');
  const tErrors = useTranslations('errors');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (scrubAt !== null) {
    return (
      <p role="alert" className="rounded-lg border border-warning bg-card p-4 text-sm dark:bg-night-3">
        {t('pending', {
          date: format.dateTime(new Date(scrubAt), { dateStyle: 'long', timeZone: 'Africa/Nairobi' }),
        })}
      </p>
    );
  }

  function confirm(): void {
    setError(null);
    startTransition(async () => {
      const res = await requestAccountDeletion({ confirm: true });
      if (res.ok) await signOutAction();
      else setError(tErrors(res.error.code));
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="text-danger">
          {t('cta')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('body')}</p>
        <ul className="list-disc space-y-1 ps-5 text-sm text-ink-2 dark:text-on-dark-2">
          <li>{t('point1')}</li>
          <li>{t('point2')}</li>
          <li>{t('point3')}</li>
        </ul>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-word">{t('confirmLabel')}</Label>
          <Input
            id="confirm-word"
            value={word}
            onChange={(e) => {
              setWord(e.target.value);
            }}
            autoComplete="off"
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
            disabled={word !== CONFIRM_WORD || pending}
            onClick={confirm}
          >
            {t('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
