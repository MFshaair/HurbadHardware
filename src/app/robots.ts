import type { MetadataRoute } from 'next';
import { routing } from '@/lib/i18n/routing';
import { absoluteUrl } from '@/lib/seo';

const PRIVATE_PATHS = ['/checkout', '/account', '/cart', '/compare', '/search'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/api',
          ...routing.locales.flatMap((l) => PRIVATE_PATHS.map((p) => `/${l}${p}`)),
        ],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
