import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MarkdownField } from '@/components/admin/products/MarkdownField';

afterEach(() => {
  cleanup();
});

describe('MarkdownField', () => {
  it('reports edits and renders a sanitised preview', async () => {
    const onChange = vi.fn();
    render(<MarkdownField label="Description (EN)" value="# Hello" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Description (EN)'), { target: { value: '## Bye' } });
    expect(onChange).toHaveBeenCalledWith('## Bye');
    // Radix's TabsTrigger needs a fuller pointer-event sequence than a bare fireEvent.click to
    // actually activate — confirmed by first trying fireEvent.click, which left the preview
    // panel's data-state at "inactive".
    await userEvent.click(screen.getByRole('tab', { name: 'Preview' }));
    // `Markdown` is `next/dynamic`-wrapped (Task 19): its content only appears once that lazy
    // chunk resolves.
    expect(await screen.findByRole('heading', { name: 'Hello' })).toBeInTheDocument();
  });
});
