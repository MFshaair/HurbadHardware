import type { PaymentProvider } from '../ports';

export const telebirrProvider: PaymentProvider = new Proxy({} as PaymentProvider, {
  get() {
    throw new Error('telebirr provider is implemented in Phase 3 Task 13');
  },
});
