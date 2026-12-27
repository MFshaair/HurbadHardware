import type { PaymentProvider } from '../ports';

export const waafipayProvider: PaymentProvider = new Proxy({} as PaymentProvider, {
  get() {
    throw new Error('waafipay provider is implemented in Phase 3 Task 11');
  },
});
