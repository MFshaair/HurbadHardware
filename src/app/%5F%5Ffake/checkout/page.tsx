import { db } from '@/lib/db';
import { assertFakeMode } from '../guard';
import { fakeFail, fakePay } from './actions';

export const dynamic = 'force-dynamic';

export default async function FakeCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ paymentId?: string; returnUrl?: string }>;
}) {
  assertFakeMode();
  const { paymentId = '', returnUrl = '/' } = await searchParams;
  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: { order: { select: { orderNumber: true } } },
  });
  if (!payment)
    return (
      <main>
        <h1>Unknown payment</h1>
      </main>
    );

  return (
    <main style={{ maxWidth: 480, margin: '4rem auto', fontFamily: 'system-ui' }}>
      <h1 data-testid="fake-checkout-title">Fake hosted checkout</h1>
      <p data-testid="fake-order-number">Order {payment.order.orderNumber}</p>
      <p data-testid="fake-amount">
        {payment.amountMinor} {payment.currency} (minor units)
      </p>
      <form action={fakePay} style={{ display: 'inline-block', marginRight: 12 }}>
        <input type="hidden" name="paymentId" value={payment.id} />
        <input type="hidden" name="returnUrl" value={returnUrl} />
        <button type="submit" data-testid="fake-pay">
          Pay
        </button>
      </form>
      <form action={fakeFail} style={{ display: 'inline-block' }}>
        <input type="hidden" name="paymentId" value={payment.id} />
        <input type="hidden" name="returnUrl" value={returnUrl} />
        <button type="submit" data-testid="fake-fail">
          Fail
        </button>
      </form>
    </main>
  );
}
