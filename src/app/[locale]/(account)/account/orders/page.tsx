import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect, Link } from '@/lib/i18n/navigation';
import { listMyOrders, ORDERS_PAGE_SIZE } from '@/features/orders';
import { OrderList } from '@/components/account/order-list';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ page?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account.orders' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function AccountOrdersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({ href: { pathname: '/sign-in', query: { next: '/account/orders' } }, locale });
    return null;
  }

  const page = Number((await searchParams).page ?? '1') || 1;
  const [t, { items, total }] = await Promise.all([
    getTranslations('account.orders'),
    listMyOrders(session.user.id, page),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE));

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">{t('title')}</h2>
      <OrderList orders={items} />
      {pageCount > 1 ? (
        <nav
          aria-label={t('pageOf', { page, pageCount })}
          className="flex items-center justify-between text-sm"
        >
          {page > 1 ? (
            <Link href={{ pathname: '/account/orders', query: { page: page - 1 } }}>{t('previousPage')}</Link>
          ) : (
            <span />
          )}
          <span className="text-ink-2 dark:text-on-dark-2">{t('pageOf', { page, pageCount })}</span>
          {page < pageCount ? (
            <Link href={{ pathname: '/account/orders', query: { page: page + 1 } }}>{t('nextPage')}</Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
