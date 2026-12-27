import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect, Link } from '@/lib/i18n/navigation';
import { listMyOrders } from '@/features/orders';
import { getLoyaltySummary } from '@/features/loyalty';
import { OrderList } from '@/components/account/order-list';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function AccountOverviewPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({ href: { pathname: '/sign-in', query: { next: '/account' } }, locale });
    return null;
  }

  const [t, orders, loyalty] = await Promise.all([
    getTranslations('account'),
    listMyOrders(session.user.id, 1),
    getLoyaltySummary(session.user.id),
  ]);

  return (
    <div className="space-y-8">
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark">
          <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('overview.orders')}</p>
          <p className="mt-1 font-display text-3xl font-bold">{orders.total}</p>
          <Link
            href="/account/orders"
            className="mt-2 inline-block text-sm font-medium text-primary underline"
          >
            {t('overview.viewOrders')}
          </Link>
        </div>
        <div className="rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark">
          <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('overview.points')}</p>
          <p className="mt-1 font-display text-3xl font-bold">{loyalty.balance}</p>
          <Link
            href="/account/loyalty"
            className="mt-2 inline-block text-sm font-medium text-primary underline"
          >
            {t('overview.viewLoyalty')}
          </Link>
        </div>
      </section>
      <section>
        <h2 className="font-display text-xl font-bold">{t('overview.recentOrders')}</h2>
        <div className="mt-4">
          <OrderList orders={orders.items.slice(0, 3)} />
        </div>
      </section>
    </div>
  );
}
