'use client';

import { useState, useTransition } from 'react';
import { Heart } from 'lucide-react';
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
} from '@/components/ui/dialog';
import { Link, usePathname } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils';
import { useStore } from '@/components/layout/store-context';
import { toggleWishlist } from '@/features/wishlist/actions';

export function WishlistButton({
  productId,
  initialInWishlist,
  className,
}: {
  productId: string;
  initialInWishlist: boolean;
  className?: string;
}) {
  const t = useTranslations('wishlist');
  const tErrors = useTranslations('errors');
  const { userId } = useStore();
  const pathname = usePathname();
  const [inWishlist, setInWishlist] = useState(initialInWishlist);
  const [promptOpen, setPromptOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function handleClick(): void {
    if (userId === null) {
      setPromptOpen(true); // A7: never store a wishlist for guests
      return;
    }
    const next = !inWishlist;
    setInWishlist(next); // optimistic
    startTransition(async () => {
      const result = await toggleWishlist({ productId });
      if (result.ok) {
        setInWishlist(result.data.inWishlist);
        toast.success(result.data.inWishlist ? t('added') : t('removed'));
      } else {
        setInWishlist(!next);
        toast.error(tErrors(result.error.code));
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={className}
        aria-pressed={inWishlist}
        aria-label={inWishlist ? t('remove') : t('add')}
        disabled={pending}
        onClick={handleClick}
      >
        <Heart className={cn('h-5 w-5', inWishlist && 'fill-danger text-danger')} aria-hidden />
      </Button>

      <Dialog open={promptOpen} onOpenChange={setPromptOpen}>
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
                setPromptOpen(false);
              }}
            >
              {t('cancel')}
            </Button>
            <Button asChild>
              <Link href={{ pathname: '/sign-in', query: { next: pathname } }}>{t('signInCta')}</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
