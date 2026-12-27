import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect } from '@/lib/i18n/navigation';
import { getLoyaltySummary } from '@/features/loyalty';
import { LoyaltyLedger } from '@/components/account/loyalty-ledger';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account.loyalty' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function LoyaltyPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({ href: { pathname: '/sign-in', query: { next: '/account/loyalty' } }, locale });
    return null;
  }

  const [t, summary] = await Promise.all([
    getTranslations('account.loyalty'),
    getLoyaltySummary(session.user.id),
  ]);

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">{t('title')}</h2>
      <LoyaltyLedger summary={summary} />
    </div>
  );
}
