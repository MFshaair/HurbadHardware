import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getHomeData, getProductCards, getRecentlyViewedForUser } from '@/features/catalog';
import { HeroCarousel } from '@/components/home/hero-carousel';
import { CategoryTiles } from '@/components/home/category-tiles';
import { TrustRow } from '@/components/home/trust-row';
import { BrandStrip } from '@/components/home/brand-strip';
import { AssistantTeaser } from '@/components/home/assistant-teaser';
import { ProductRail } from '@/components/catalog/product-rail';
import { ProductGrid } from '@/components/catalog/product-grid';
import { PromoCountdown } from '@/components/catalog/promo-countdown';
import { resolveRequestContext } from '@/lib/action-context';
import { absoluteUrl, buildAlternates, jsonLdScript, organizationJsonLd } from '@/lib/seo';
import type { AppLocale } from '@/lib/i18n/routing';

interface Props {
  params: Promise<{ locale: AppLocale }>;
}

export const revalidate = 600;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'home' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: buildAlternates('', locale),
  };
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);
  const { currency, country, userId } = await resolveRequestContext();
  const [home, t] = await Promise.all([getHomeData(locale, currency, country), getTranslations('home')]);

  const recentIds = userId === null ? [] : await getRecentlyViewedForUser(userId, 8);
  const recent = recentIds.length === 0 ? [] : await getProductCards(recentIds, locale, currency, country);

  return (
    <div className="mx-auto flex max-w-[1280px] flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdScript(
          organizationJsonLd('Hurbad Hardware', absoluteUrl('/icons/icon-512.png')),
        )}
      />

      <HeroCarousel banners={home.banners} />
      <CategoryTiles tiles={home.categoryTiles} />

      {home.flashSales.length === 0 ? null : (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-foreground">{t('flashSales')}</h2>
            {home.flashSaleEndsAt === null ? null : <PromoCountdown endsAt={home.flashSaleEndsAt} />}
          </div>
          <ProductRail title="" products={home.flashSales} />
        </section>
      )}

      {home.collections.map((collection) => (
        <ProductRail key={collection.slug} title={collection.title} products={collection.items} />
      ))}

      <BrandStrip brands={home.featuredBrands} />
      <TrustRow />

      {home.newArrivals.length === 0 ? null : (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-semibold text-foreground">{t('newArrivals')}</h2>
          <ProductGrid products={home.newArrivals} priorityCount={0} />
        </section>
      )}

      {recent.length === 0 ? null : <ProductRail title={t('recentlyViewed')} products={recent} />}

      <AssistantTeaser />
    </div>
  );
}
