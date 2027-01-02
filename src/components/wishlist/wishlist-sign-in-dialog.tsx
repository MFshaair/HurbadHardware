'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Link } from '@/lib/i18n/navigation';

export function WishlistSignInDialog({
  open,
  onOpenChange,
  nextPath,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nextPath: string;
}) {
  const t = useTranslations('wishlist');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('signInTitle')}</DialogTitle>
          <DialogDescription>{t('signInDescription')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {t('cancel')}
          </Button>
          <Button asChild>
            <Link href={{ pathname: '/sign-in', query: { next: nextPath } }}>{t('signInCta')}</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
