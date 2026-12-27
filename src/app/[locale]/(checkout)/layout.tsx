import { getTranslations } from 'next-intl/server';
import { Link } from '@/lib/i18n/navigation';
import { env } from '@/lib/env';
import { ShieldCheck } from 'lucide-react';

export default async function CheckoutLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations('checkout');
  const wa = env.SUPPORT_WHATSAPP_E164.replace(/\D/g, '');
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-4 md:px-8">
          <Link href="/" className="text-lg font-semibold">
            {t('brand')}
          </Link>
          <p className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
            <ShieldCheck aria-hidden className="size-4" /> {t('secure')}
          </p>
          <a
            href={`https://wa.me/${wa}`}
            className="text-sm underline"
            rel="noreferrer noopener"
            target="_blank"
          >
            {t('help')}
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
