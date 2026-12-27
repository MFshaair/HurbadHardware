import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect, Link } from '@/lib/i18n/navigation';
import { getWishlist } from '@/features/wishlist';
import { ProductCard } from '@/components/catalog/product-card';
import { EmptyState } from '@/components/layout/empty-state';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'wishlist' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function WishlistPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session?.user.id)
    redirect({ href: { pathname: '/sign-in', query: { next: '/account/wishlist' } }, locale });

  const [t, products] = await Promise.all([
    getTranslations({ locale, namespace: 'wishlist' }),
    getWishlist(),
  ]);

  return (
    <section>
      <h1 className="mb-6 font-display text-2xl font-semibold text-foreground">{t('title')}</h1>
      {products.length === 0 ? (
        <EmptyState
          title={t('empty.title')}
          description={t('empty.description')}
          action={
            <Button asChild>
              <Link href="/">{t('empty.cta')}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <li key={product.id}>
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
