import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { AssistantChat } from '@/components/assistant/assistant-chat';
import type { ChatBubble } from '@/components/assistant/use-assistant-chat';

const state: { messages: ChatBubble[]; status: 'idle' | 'streaming' } = { messages: [], status: 'idle' };
const sendMock = vi.fn(async (_text: string) => undefined);
const resetMock = vi.fn();
vi.mock('@/components/assistant/use-assistant-chat', () => ({
  useAssistantChat: () => ({
    ...state,
    conversationId: null,
    send: sendMock,
    stop: vi.fn(),
    reset: resetMock,
  }),
}));
vi.mock('@/components/cart/add-to-cart-button', () => ({
  AddToCartButton: ({ variantId }: { variantId: string }) => <button type="button">add {variantId}</button>,
}));

const card = {
  id: 'p1',
  slug: 'tecno-spark-30-5g',
  name: 'Tecno Spark 30 5G',
  brand: { name: 'Tecno', slug: 'tecno' },
  category: { slug: 'smartphones', path: 'smartphones', name: 'Smartphones' },
  image: null,
  price: { price: { amount: 24900, currency: 'USD' }, compareAt: null, usdCents: 24900, promotion: null },
  ratingAvg: 4.2,
  ratingCount: 7,
  availability: 'IN_STOCK',
  defaultVariantId: 'v1',
  isNew: true,
  hasOfficialWarranty: true,
} as const;

function renderChat(props: Record<string, unknown> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AssistantChat {...props} />
    </NextIntlClientProvider>,
  );
}

describe('AssistantChat', () => {
  it('shows suggested prompts on an empty transcript and sends the one clicked', async () => {
    state.messages = [];
    state.status = 'idle';
    renderChat();
    const chip = screen.getByRole('button', { name: en.assistant.suggested.budgetPhone });
    await userEvent.click(chip);
    expect(sendMock).toHaveBeenCalledWith(en.assistant.suggested.budgetPhone);
  });

  it('shows product-mode suggestions when a productSlug is given', () => {
    state.messages = [];
    renderChat({ productSlug: 'tecno-spark-30-5g' });
    expect(screen.getByRole('button', { name: en.assistant.suggestedProduct.inStock })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: en.assistant.suggested.budgetPhone }),
    ).not.toBeInTheDocument();
  });

  it('renders markdown answers and a product card with an add-to-cart button', () => {
    state.messages = [
      { id: 'b1', role: 'user', text: 'best phone', products: [] },
      {
        id: 'b2',
        role: 'assistant',
        text: 'Here is what I found:\n\n- **Tecno Spark 30 5G**',
        products: [card],
      },
    ];
    renderChat();
    expect(screen.getByText('Tecno Spark 30 5G', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'add v1' })).toBeInTheDocument();
  });

  it('renders the localised error message for an error bubble', () => {
    state.messages = [
      { id: 'b1', role: 'user', text: 'x', products: [] },
      { id: 'b2', role: 'assistant', text: '', products: [], errorCode: 'RATE_LIMITED' },
    ];
    renderChat();
    expect(screen.getByRole('alert')).toHaveTextContent(en.assistant.errors.RATE_LIMITED);
  });

  it('submits the textarea with the send button and clears it', async () => {
    state.messages = [];
    state.status = 'idle';
    renderChat();
    const box = screen.getByLabelText(en.assistant.inputLabel);
    await userEvent.type(box, 'hello there');
    await userEvent.click(screen.getByRole('button', { name: en.assistant.send }));
    expect(sendMock).toHaveBeenCalledWith('hello there');
    await waitFor(() => {
      expect(box).toHaveValue('');
    });
  });

  it('shows the thinking indicator and a stop button while streaming', () => {
    state.messages = [
      { id: 'b1', role: 'user', text: 'x', products: [] },
      { id: 'b2', role: 'assistant', text: '', products: [] },
    ];
    state.status = 'streaming';
    renderChat();
    expect(screen.getByText(en.assistant.thinking)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: en.assistant.stop })).toBeInTheDocument();
  });

  it('marks the transcript as a polite live region', () => {
    state.messages = [];
    state.status = 'idle';
    renderChat();
    expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'polite');
  });
});
