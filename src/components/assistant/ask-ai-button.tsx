import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/i18n/navigation';

export function AskAiButton({ productSlug }: { productSlug: string }) {
  const t = useTranslations('assistant');
  return (
    <Button asChild variant="outline" className="w-full sm:w-auto">
      <Link href={`/assistant?product=${productSlug}`}>
        <Sparkles aria-hidden className="mr-2 size-4" />
        {t('askAboutProduct')}
      </Link>
    </Button>
  );
}
