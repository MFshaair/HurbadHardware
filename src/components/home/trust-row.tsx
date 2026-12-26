import { BadgeCheckIcon, MessageCircleIcon, TruckIcon, WalletIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

export async function TrustRow() {
  const t = await getTranslations('home');
  const items = [
    { Icon: BadgeCheckIcon, label: t('trust.warranty') },
    { Icon: WalletIcon, label: t('trust.payments') },
    { Icon: TruckIcon, label: t('trust.delivery') },
    { Icon: MessageCircleIcon, label: t('trust.support') },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 rounded-lg border border-hairline bg-card p-4 md:grid-cols-4 dark:border-hairline-dark">
      {items.map(({ Icon, label }) => (
        <li key={label} className="flex items-center gap-2 text-sm text-ink-2 dark:text-on-dark-2">
          <Icon className="size-5 shrink-0 text-primary" aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}
