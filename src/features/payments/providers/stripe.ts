import type { PaymentProvider } from '../ports';

export const stripeProvider: PaymentProvider = new Proxy({} as PaymentProvider, {
  get() {
    throw new Error('stripe provider is implemented in Phase 3 Task 14');
  },
});
