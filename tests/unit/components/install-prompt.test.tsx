import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { InstallPrompt } from '@/components/install-prompt';

function fireInstallEvent() {
  const prompt = vi.fn(async () => undefined);
  const event = Object.assign(new Event('beforeinstallprompt'), {
    prompt,
    userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'android' }),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return prompt;
}

function renderPrompt() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <InstallPrompt />
    </NextIntlClientProvider>,
  );
}

describe('InstallPrompt', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('stays hidden on the first page view', () => {
    renderPrompt();
    fireInstallEvent();
    expect(screen.queryByText(en.pwa.installTitle)).not.toBeInTheDocument();
    expect(localStorage.getItem('hh_pwa_views')).toBe('1');
  });

  it('appears from the second page view once the browser offers installation', () => {
    localStorage.setItem('hh_pwa_views', '1');
    renderPrompt();
    fireInstallEvent();
    expect(screen.getByText(en.pwa.installTitle)).toBeInTheDocument();
  });

  it('calls the browser prompt when Install is pressed', async () => {
    localStorage.setItem('hh_pwa_views', '5');
    renderPrompt();
    const prompt = fireInstallEvent();
    await userEvent.click(screen.getByRole('button', { name: en.pwa.install }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByText(en.pwa.installTitle)).not.toBeInTheDocument();
  });

  it('remembers a dismissal and never shows again', async () => {
    localStorage.setItem('hh_pwa_views', '5');
    const { unmount } = renderPrompt();
    fireInstallEvent();
    await userEvent.click(screen.getByRole('button', { name: en.pwa.dismiss }));
    expect(localStorage.getItem('hh_pwa_dismissed')).toBe('1');
    unmount();

    renderPrompt();
    fireInstallEvent();
    expect(screen.queryByText(en.pwa.installTitle)).not.toBeInTheDocument();
  });

  it('never renders when the browser does not offer installation', () => {
    localStorage.setItem('hh_pwa_views', '5');
    renderPrompt();
    expect(screen.queryByText(en.pwa.installTitle)).not.toBeInTheDocument();
  });
});
