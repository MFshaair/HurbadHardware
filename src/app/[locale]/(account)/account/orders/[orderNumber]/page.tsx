import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect } from '@/lib/i18n/navigation';
import { AppError } from '@/lib/errors';
import { getOrder } from '@/features/orders';
import { OrderDetail } from '@/components/account/order-detail';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale; orderNumber: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { orderNumber } = await params;
  return { title: orderNumber, robots: { index: false, follow: false } };
}

export default async function AccountOrderDetailPage({ params }: Props) {
  const { locale, orderNumber } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({
      href: { pathname: '/sign-in', query: { next: `/account/orders/${orderNumber}` } },
      locale,
    });
    return null;
  }

  // `getOrder` is a Server Action (auth: 'public', IDOR-checked via assertOrderAccess); calling it
  // directly from this Server Component re-uses the same access check rather than duplicating it.
  const res = await getOrder({ orderNumber });
  if (!res.ok) {
    // `getOrderByNumber` misses with ORDER_NOT_FOUND; assertOrderAccess denies ownership with
    // NOT_FOUND (11 §2) — both must 404 here so a customer can never tell "doesn't exist" from
    // "isn't yours".
    if (res.error.code === 'ORDER_NOT_FOUND' || res.error.code === 'NOT_FOUND') notFound();
    throw new AppError(res.error.code, res.error.message);
  }
  return <OrderDetail order={res.data} />;
}
