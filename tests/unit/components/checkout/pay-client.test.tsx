import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { PayClient } from '@/components/checkout/PayClient';
import type { PaymentMethodDTO } from '@/features/payments';

const pollPaymentStatus = vi.fn();
const retryPayment = vi.fn();
const replace = vi.fn();
vi.mock('@/features/payments/actions', () => ({
  pollPaymentStatus: (...a: unknown[]): unknown => pollPaymentStatus(...a),
  retryPayment: (...a: unknown[]): unknown => retryPayment(...a),
}));
vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: (): unknown => ({ replace, push: replace }),
}));

const methods = [
  {
    method: 'EVC_PLUS',
    provider: 'WAAFIPAY',
    displayName: 'EVC Plus',
    instructions: null,
    chargeCurrency: 'USD',
    requiresPayerPhone: true,
    position: 1,
  },
  {
    method: 'CARD',
    provider: 'STRIPE',
    displayName: 'Visa / Mastercard',
    instructions: null,
    chargeCurrency: 'USD',
    requiresPayerPhone: false,
    position: 5,
  },
] as unknown as PaymentMethodDTO[];

const pushPayment = {
  id: 'p1',
  kind: 'push' as const,
  status: 'PENDING' as const,
  checkoutUrl: null,
  method: 'EVC_PLUS' as const,
  maskedPayerPhone: '+2526****678',
  expiresAt: new Date(Date.now() + 120_000).toISOString(),
};
const wrap = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  pollPaymentStatus.mockReset();
  retryPayment.mockReset();
  replace.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('PayClient — push', () => {
  it('shows the confirm-on-your-phone copy with the masked number and a countdown', () => {
    pollPaymentStatus.mockResolvedValue({
      ok: true,
      data: { status: 'PENDING', orderNumber: 'HH-260910-ABCDE', orderStatus: 'PENDING_PAYMENT' },
    });
    wrap(
      <PayClient
        orderId="o1"
        orderNumber="HH-260910-ABCDE"
        payment={pushPayment}
        methods={methods}
        autoRedirect={false}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Confirm on your phone' })).toBeInTheDocument();
    expect(screen.getByText(/\+2526\*\*\*\*678/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for your confirmation…');
  });

  it('polls every 3 seconds and redirects to the confirmation on success', async () => {
    pollPaymentStatus
      .mockResolvedValueOnce({
        ok: true,
        data: { status: 'PENDING', orderNumber: 'HH-260910-ABCDE', orderStatus: 'PENDING_PAYMENT' },
      })
      .mockResolvedValue({
        ok: true,
        data: { status: 'SUCCEEDED', orderNumber: 'HH-260910-ABCDE', orderStatus: 'CONFIRMED' },
      });
    wrap(
      <PayClient
        orderId="o1"
        orderNumber="HH-260910-ABCDE"
        payment={pushPayment}
        methods={methods}
        autoRedirect={false}
      />,
    );
    await vi.advanceTimersByTimeAsync(3_100);
    await vi.advanceTimersByTimeAsync(3_100);
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/order/HH-260910-ABCDE/confirmation');
    });
  });

  it('shows the failure state with retry and change-method after a FAILED poll and stops polling', async () => {
    pollPaymentStatus.mockResolvedValue({
      ok: true,
      data: { status: 'FAILED', orderNumber: 'HH-260910-ABCDE', orderStatus: 'PAYMENT_FAILED' },
    });
    wrap(
      <PayClient
        orderId="o1"
        orderNumber="HH-260910-ABCDE"
        payment={pushPayment}
        methods={methods}
        autoRedirect={false}
      />,
    );
    await vi.advanceTimersByTimeAsync(3_100);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'The payment did not go through' })).toBeInTheDocument();
    });
    const callsAfterFailure = pollPaymentStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(9_000);
    expect(pollPaymentStatus.mock.calls.length).toBe(callsAfterFailure);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose another method' })).toBeInTheDocument();
  });

  it('retries with the same method and restarts polling', async () => {
    pollPaymentStatus.mockResolvedValue({
      ok: true,
      data: { status: 'FAILED', orderNumber: 'HH-260910-ABCDE', orderStatus: 'PAYMENT_FAILED' },
    });
    retryPayment.mockResolvedValue({
      ok: true,
      data: {
        paymentId: 'p2',
        kind: 'push',
        orderNumber: 'HH-260910-ABCDE',
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
    });
    wrap(
      <PayClient
        orderId="o1"
        orderNumber="HH-260910-ABCDE"
        payment={pushPayment}
        methods={methods}
        autoRedirect={false}
      />,
    );
    await vi.advanceTimersByTimeAsync(3_100);
    await waitFor(() => screen.getByRole('button', { name: 'Try again' }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(retryPayment).toHaveBeenCalledWith({
        orderId: 'o1',
        paymentMethod: 'EVC_PLUS',
        payerPhone: undefined,
      });
    });
  });

  it('choosing another method shows the picker and retries with the new one', async () => {
    pollPaymentStatus.mockResolvedValue({
      ok: true,
      data: { status: 'FAILED', orderNumber: 'HH-260910-ABCDE', orderStatus: 'PAYMENT_FAILED' },
    });
    retryPayment.mockResolvedValue({
      ok: true,
      data: {
        paymentId: 'p3',
        kind: 'redirect',
        checkoutUrl: 'https://pay.example/x',
        orderNumber: 'HH-260910-ABCDE',
        status: 'PENDING',
      },
    });
    wrap(
      <PayClient
        orderId="o1"
        orderNumber="HH-260910-ABCDE"
        payment={pushPayment}
        methods={methods}
        autoRedirect={false}
      />,
    );
    await vi.advanceTimersByTimeAsync(3_100);
    await waitFor(() => screen.getByRole('button', { name: 'Choose another method' }));
    await userEvent.click(screen.getByRole('button', { name: 'Choose another method' }));
    await userEvent.click(screen.getByRole('radio', { name: /Visa \/ Mastercard/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(retryPayment).toHaveBeenCalledWith({
        orderId: 'o1',
        paymentMethod: 'CARD',
        payerPhone: undefined,
      });
    });
  });
});

describe('PayClient — redirect', () => {
  it('offers the manual link and does not auto-navigate when returning with ret=1', () => {
    pollPaymentStatus.mockResolvedValue({
      ok: true,
      data: { status: 'PENDING', orderNumber: 'HH-260910-ABCDE', orderStatus: 'PENDING_PAYMENT' },
    });
    const assign = vi.fn();
    vi.stubGlobal('location', Object.assign({}, window.location, { assign }));
    wrap(
      <PayClient
        orderId="o1"
        orderNumber="HH-260910-ABCDE"
        payment={{
          ...pushPayment,
          kind: 'redirect',
          checkoutUrl: 'https://pay.example/x',
          method: 'CARD',
          maskedPayerPhone: null,
        }}
        methods={methods}
        autoRedirect={false}
      />,
    );
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Go to the payment page' })).toHaveAttribute(
      'href',
      'https://pay.example/x',
    );
    vi.unstubAllGlobals();
  });
});
