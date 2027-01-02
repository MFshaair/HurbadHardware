'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';

export function CompareConflictDialog({
  open,
  onOpenChange,
  onReplace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReplace: () => void;
}) {
  const t = useTranslations('compare');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{t('replaceTitle')}</DialogTitle>
        <DialogDescription>{t('replaceDescription')}</DialogDescription>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t('cancel')}</Button>
          </DialogClose>
          <Button onClick={onReplace}>{t('replace')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
