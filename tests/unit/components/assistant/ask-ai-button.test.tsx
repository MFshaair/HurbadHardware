import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { AskAiButton } from '@/components/assistant/ask-ai-button';

vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('AskAiButton', () => {
  it('links to the assistant page with the product slug', () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <AskAiButton productSlug="tecno-spark-30-5g" />
      </NextIntlClientProvider>,
    );
    const link = screen.getByRole('link', { name: en.assistant.askAboutProduct });
    expect(link).toHaveAttribute('href', '/assistant?product=tecno-spark-30-5g');
  });
});
