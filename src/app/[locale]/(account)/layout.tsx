import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect } from '@/lib/i18n/navigation';
import { AccountNav } from '@/components/account/account-nav';

export const dynamic = 'force-dynamic';

export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({ href: { pathname: '/sign-in', query: { next: '/account' } }, locale });
    return null;
  }

  const t = await getTranslations('account');
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
      <div className="mt-6 grid gap-8 lg:grid-cols-[220px_1fr]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <AccountNav />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
