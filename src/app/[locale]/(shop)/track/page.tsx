import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { resolveRequestContext } from '@/lib/action-context';
import { TrackForm } from '@/components/track/track-form';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ order?: string }>;
}

export async function generateMetadata({ params }: { params: Props['params'] }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'track' });
  return { title: t('title'), description: t('subtitle') };
}

export default async function TrackPage({ searchParams }: Props) {
  const t = await getTranslations('track');
  const { order } = await searchParams;
  const { country } = await resolveRequestContext();
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
      <p className="mt-2 text-ink-2 dark:text-on-dark-2">{t('subtitle')}</p>
      <div className="mt-8">
        <TrackForm defaultOrderNumber={order ?? ''} country={country} />
      </div>
    </main>
  );
}
