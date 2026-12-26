import { SparklesIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/lib/i18n/navigation';
import { Button } from '@/components/ui/button';

/**
 * `/[locale]/assistant` ships in Phase 6 (RECONCILIATION F5). The link is kept dangling
 * intentionally — Phase 0's catch-all `not-found` handles it until Phase 6 fills the route.
 */
export async function AssistantTeaser() {
  const t = await getTranslations('home');
  return (
    <section className="flex flex-col items-start gap-3 rounded-lg border border-hairline bg-card p-6 md:flex-row md:items-center md:justify-between dark:border-hairline-dark">
      <div className="flex items-start gap-3">
        <SparklesIcon className="mt-1 size-6 text-primary" aria-hidden />
        <div>
          <h2 className="font-display text-xl font-semibold text-foreground">{t('assistant.title')}</h2>
          <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('assistant.description')}</p>
        </div>
      </div>
      <Button asChild variant="outline">
        <Link href="/assistant">{t('assistant.cta')}</Link>
      </Button>
    </section>
  );
}
