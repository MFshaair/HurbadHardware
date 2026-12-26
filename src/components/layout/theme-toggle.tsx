'use client';

import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { value: 'system', Icon: MonitorIcon },
  { value: 'light', Icon: SunIcon },
  { value: 'dark', Icon: MoonIcon },
] as const;

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations('common.theme');
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // next-themes only knows the resolved theme on the client; render a stable shell first.
  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div
      role="radiogroup"
      aria-label={t('label')}
      className={cn('inline-flex rounded-full border border-input bg-card p-0.5', className)}
    >
      {OPTIONS.map(({ value, Icon }) => {
        const checked = mounted && (theme ?? 'system') === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={t(value)}
            title={t(value)}
            onClick={() => {
              setTheme(value);
            }}
            className={cn(
              'flex size-9 items-center justify-center rounded-full text-ink-2 dark:text-on-dark-2',
              checked && 'bg-accent text-accent-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
