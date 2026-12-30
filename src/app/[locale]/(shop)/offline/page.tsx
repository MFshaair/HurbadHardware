import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/i18n/navigation';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: 'en', namespace: 'pwa' });
  return { title: t('offlineTitle'), robots: { index: false, follow: false } };
}

/**
 * RECONCILIATION.md F6: the service worker's offline fallback (src/app/sw.ts) hardcodes a single
 * URL, `/en/offline`, regardless of the visitor's locale — a cached page can't resolve cookie
 * state. So this is the only locale variant that exists (`/so/offline` 404s via this guard), and
 * its copy shows both languages at once rather than just English.
 */
export default async function OfflinePage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);
  if (locale !== 'en') notFound();

  const [tEn, tSo] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'pwa' }),
    getTranslations({ locale: 'so', namespace: 'pwa' }),
  ]);

  return (
    <div className="mx-auto max-w-md space-y-8 px-4 py-16 text-center">
      <div className="space-y-4">
        <h1 className="font-display text-2xl">{tEn('offlineTitle')}</h1>
        <p className="text-ink-2">{tEn('offlineBody')}</p>
      </div>
      <div className="space-y-4 border-t border-hairline pt-8 dark:border-hairline-dark">
        <h2 className="font-display text-2xl">{tSo('offlineTitle')}</h2>
        <p className="text-ink-2">{tSo('offlineBody')}</p>
      </div>
      <Button asChild>
        <Link href="/">
          {tEn('goHome')} / {tSo('goHome')}
        </Link>
      </Button>
    </div>
  );
}
