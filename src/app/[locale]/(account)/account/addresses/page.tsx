import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect } from '@/lib/i18n/navigation';
import { db } from '@/lib/db';
import { listAddressesService } from '@/features/users/service';
import { resolveRequestContext } from '@/lib/action-context';
import { AddressList } from '@/components/account/address-list';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account.addresses' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function AddressesPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({ href: { pathname: '/sign-in', query: { next: '/account/addresses' } }, locale });
    return null;
  }

  const [t, ctx, addresses, zones] = await Promise.all([
    getTranslations('account.addresses'),
    resolveRequestContext(),
    listAddressesService(session.user.id),
    db.deliveryZone.findMany({
      where: { isActive: true },
      select: { country: true, city: true },
      orderBy: [{ country: 'asc' }, { city: 'asc' }],
    }),
  ]);

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">{t('title')}</h2>
      <AddressList initial={addresses} zones={zones} defaultCountry={ctx.country} />
    </div>
  );
}
