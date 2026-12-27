import { redirect } from '@/lib/i18n/navigation';
import { resolveRequestContext } from '@/lib/action-context';
import { getCheckoutState } from '@/features/checkout';
import { AppError } from '@/lib/errors';
import { CheckoutView } from '@/components/checkout/CheckoutView';

export const dynamic = 'force-dynamic';
export const maxDuration = 90; // 05 §5.1 — placeOrder can block on the WaafiPay USSD call

export default async function CheckoutPage() {
  const { userId, cartToken, locale, currency, country } = await resolveRequestContext();
  try {
    const initialState = await getCheckoutState({ userId, cartToken, locale, currency, country });
    return <CheckoutView initialState={initialState} />;
  } catch (e) {
    if (e instanceof AppError && e.code === 'CART_EMPTY') redirect({ href: '/cart', locale });
    throw e;
  }
}
