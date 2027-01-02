'use client';

import { useState, useTransition } from 'react';
import { Heart } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePathname } from '@/lib/i18n/navigation';
import { cn } from '@/lib/utils';
import { useStore } from '@/components/layout/store-context';
import { toggleWishlist } from '@/features/wishlist/actions';

/**
 * `WishlistButton` renders once per product card, so its guest-sign-in-prompt `Dialog` (and the
 * Radix `Dialog` runtime it needs) is split into its own lazily-fetched chunk (Task 19/24,
 * 01-product-spec.md §6's 180 kB budget): most visitors never hit this rare guest-only path.
 */
const WishlistSignInDialog = dynamic(() =>
  import('./wishlist-sign-in-dialog').then((m) => m.WishlistSignInDialog),
);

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

      {promptOpen && (
        <WishlistSignInDialog open={promptOpen} onOpenChange={setPromptOpen} nextPath={pathname} />
      )}
    </>
  );
}
