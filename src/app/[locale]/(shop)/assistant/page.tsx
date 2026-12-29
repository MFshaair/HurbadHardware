import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { AssistantChat } from '@/components/assistant/assistant-chat';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ product?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'assistant' });
  // Chat state is per-visitor; keep it out of search results.
  return { title: t('title'), description: t('tagline'), robots: { index: false, follow: true } };
}

export default async function AssistantPage({ params, searchParams }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);
  const { product } = await searchParams;
  const productSlug = product && /^[a-z0-9-]+$/.test(product) ? product : undefined;

  return (
    <div className="mx-auto flex h-[calc(100dvh-12rem)] w-full max-w-3xl flex-col px-4 py-6">
      <AssistantChat productSlug={productSlug} autoFocus />
    </div>
  );
}
