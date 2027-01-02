import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { ContactForm } from '@/components/contact/contact-form';
import { getStoreSettings } from '@/features/store';
import { resolveRequestContext } from '@/lib/action-context';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'contact' });
  return { title: t('title'), description: t('intro') };
}

export default async function ContactPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);
  const [t, settings, ctx] = await Promise.all([
    getTranslations({ locale, namespace: 'contact' }),
    getStoreSettings(locale),
    resolveRequestContext(),
  ]);

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="font-display text-3xl">{t('title')}</h1>
        <p className="text-ink-2">{t('intro')}</p>
        <a
          className="text-primary-deep underline dark:text-primary"
          href={`https://wa.me/${settings.supportWhatsapp.replace(/\D/g, '')}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('whatsappAlternative')}
        </a>
      </header>
      <ContactForm country={ctx.country} />
    </div>
  );
}
