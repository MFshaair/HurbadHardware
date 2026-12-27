import type { PaymentProvider } from '../ports';

export const codProvider: PaymentProvider = new Proxy({} as PaymentProvider, {
  get() {
    throw new Error('cod provider is implemented in Phase 3 Task 11');
  },
});
