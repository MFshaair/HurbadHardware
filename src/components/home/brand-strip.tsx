import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/lib/i18n/navigation';
import type { HomeDataDTO } from '@/features/catalog/dto';

export async function BrandStrip({ brands }: { brands: HomeDataDTO['featuredBrands'] }) {
  const t = await getTranslations('home');
  if (brands.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-xl font-semibold text-foreground">{t('featuredBrands')}</h2>
      <ul className="flex flex-wrap items-center gap-4">
        {brands.map((brand) => (
          <li key={brand.slug}>
            <Link
              href={`/b/${brand.slug}`}
              className="flex h-14 w-28 items-center justify-center rounded-md border border-hairline bg-card p-2 dark:border-hairline-dark"
            >
              {brand.logo === null ? (
                <span className="text-sm text-ink-2 dark:text-on-dark-2">{brand.name}</span>
              ) : (
                <Image
                  src={brand.logo.url}
                  alt={brand.name}
                  width={96}
                  height={40}
                  sizes="96px"
                  className="object-contain"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
