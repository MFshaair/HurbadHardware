import type { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { routing } from '@/lib/i18n/routing';
import { absoluteUrl } from '@/lib/seo';

/** Split into multiple sitemaps if this is ever exceeded (08 §9). */
const MAX_URLS = 5000;

function entry(path: string, lastModified?: Date, priority = 0.5): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(routing.locales.map((l) => [l, absoluteUrl(`/${l}${path}`)]));
  return routing.locales.map((locale) => ({
    url: absoluteUrl(`/${locale}${path}`),
    ...(lastModified === undefined ? {} : { lastModified }),
    changeFrequency: 'daily' as const,
    priority,
    alternates: { languages },
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories, brands, pages] = await Promise.all([
    db.product.findMany({
      where: { status: 'ACTIVE', deletedAt: null },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: MAX_URLS,
    }),
    db.category.findMany({ where: { isActive: true }, select: { path: true, updatedAt: true } }),
    db.brand.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
    db.contentPage.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }),
  ]);

  return [
    ...entry('', undefined, 1),
    ...categories.flatMap((c) => entry(`/c/${c.path}`, c.updatedAt, 0.8)),
    ...brands.flatMap((b) => entry(`/b/${b.slug}`, b.updatedAt, 0.6)),
    ...products.flatMap((p) => entry(`/p/${p.slug}`, p.updatedAt, 0.7)),
    ...pages.flatMap((p) => entry(`/pages/${p.slug}`, p.updatedAt, 0.3)),
  ];
}
