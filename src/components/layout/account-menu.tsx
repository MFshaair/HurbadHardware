'use client';

import dynamic from 'next/dynamic';
import { UserIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/lib/i18n/navigation';

/**
 * The signed-in dropdown (and the Radix `DropdownMenu` primitive it needs, ~11 kB gzipped) is
 * split into its own lazily-fetched chunk (Task 19/24, 01-product-spec.md §6's 180 kB budget):
 * most page loads are guests, who only ever see the plain sign-in link below, but the whole
 * module — including the unconditionally-imported Radix dependency — used to load for every
 * visitor regardless, since ES modules execute in full once imported no matter which branch of
 * `AccountMenu` actually renders.
 */
const AccountMenuSignedIn = dynamic(() =>
  import('./account-menu-signed-in').then((m) => m.AccountMenuSignedIn),
);

export function AccountMenu({
  isSignedIn,
  signOutAction,
}: {
  isSignedIn: boolean;
  signOutAction: () => Promise<void>;
}) {
  const t = useTranslations('nav');

  if (!isSignedIn) {
    return (
      <Link
        href="/sign-in"
        aria-label={t('signIn')}
        className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
      >
        <UserIcon aria-hidden="true" className="size-5" />
      </Link>
    );
  }

  return <AccountMenuSignedIn signOutAction={signOutAction} />;
}
