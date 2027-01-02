'use client';

import type { CountryCode, CurrencyCode } from '@prisma/client';
import { MenuIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CategoryNodeDTO } from '@/features/catalog';

export interface MobileNavProps {
  categories: CategoryNodeDTO[];
  currency: CurrencyCode;
  country: CountryCode;
  isSignedIn: boolean;
  phone: string;
}

/**
 * The drawer's content (categories accordion, country/currency/locale switchers, WhatsApp link) —
 * and the Radix `Sheet`/`Accordion` runtime it needs — is split into its own lazily-fetched chunk
 * (Phase 7 Task 13's measure-fix loop). A plain `next/dynamic` wrapper around the *whole* original
 * `MobileNav` did not actually defer this: it's rendered unconditionally from `Header`, a Server
 * Component, so `ssr: true` (the default) still reaches and needs it for every page's immediate
 * hydration, confirmed by curling the real HTML response and finding a genuine `<script async
 * src=".../227-*.js">` tag on every page, and by Lighthouse's `unused-javascript` audit flagging
 * most of that chunk's bytes as unused (most visits never open the drawer at all). Keeping only
 * this trigger button eager and gating the drawer's content behind real client state — `open`,
 * `false` on first render — is the same fix already proven for `FilterSheet`.
 */
const MobileNavContent = dynamic(() => import('./mobile-nav-content').then((m) => m.MobileNavContent));

export function MobileNav({ categories, currency, country, isSignedIn, phone }: MobileNavProps) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('openMenu')}
        onClick={() => {
          setOpen(true);
        }}
      >
        <MenuIcon aria-hidden className="size-5" />
      </Button>
      {open && (
        <MobileNavContent
          categories={categories}
          currency={currency}
          country={country}
          isSignedIn={isSignedIn}
          phone={phone}
          open={open}
          onOpenChange={setOpen}
        />
      )}
    </>
  );
}
