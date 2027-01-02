'use client';

import type { CountryCode } from '@prisma/client';
import { XIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { defaultCurrencyForCountry } from '@/lib/geo';

export function CountrySwitchConfirmDialog({
  pendingCountry,
  onClose,
  onApply,
}: {
  pendingCountry: CountryCode;
  onClose: () => void;
  onApply: (alsoSwitchCurrency: boolean) => void;
}) {
  const t = useTranslations('common');
  const tNav = useTranslations('nav');

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogClose asChild>
          <Button variant="ghost" size="icon" aria-label={t('close')} className="absolute top-1 right-1">
            <XIcon aria-hidden="true" className="size-5" />
          </Button>
        </DialogClose>
        <DialogHeader>
          <DialogTitle>
            {tNav('switchCurrencyQuestion', { currency: defaultCurrencyForCountry(pendingCountry) })}
          </DialogTitle>
          <DialogDescription>{t('country')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button
              variant="outline"
              onClick={() => {
                onApply(false);
              }}
            >
              {tNav('keepCurrency')}
            </Button>
          </DialogClose>
          <Button
            onClick={() => {
              onApply(true);
            }}
          >
            {t('continue')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
