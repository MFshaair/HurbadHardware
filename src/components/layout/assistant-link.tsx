import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/i18n/navigation';

export function AssistantLink() {
  const t = useTranslations('nav');
  return (
    <Button asChild variant="ghost" size="icon" aria-label={t('assistant')} title={t('assistant')}>
      <Link href="/assistant">
        <Sparkles aria-hidden className="size-5" />
      </Link>
    </Button>
  );
}
