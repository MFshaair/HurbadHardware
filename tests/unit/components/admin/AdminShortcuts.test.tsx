import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
import { AdminShortcuts } from '@/components/admin/shell/AdminShortcuts';

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe('AdminShortcuts', () => {
  it('g then o navigates to orders; / focuses search', () => {
    render(
      <>
        <input id="admin-global-search" />
        <AdminShortcuts />
      </>,
    );
    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 'o' });
    expect(push).toHaveBeenCalledWith('/admin/orders');
    fireEvent.keyDown(window, { key: '/' });
    expect(document.activeElement?.id).toBe('admin-global-search');
  });
  it('ignores keys typed inside inputs', () => {
    render(
      <>
        <input id="other" />
        <AdminShortcuts />
      </>,
    );
    const input = document.getElementById('other')!;
    input.focus();
    fireEvent.keyDown(input, { key: 'g' });
    fireEvent.keyDown(input, { key: 'p' });
    expect(push).not.toHaveBeenCalledWith('/admin/products');
  });
});
