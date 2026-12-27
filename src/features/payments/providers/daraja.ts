import type { PaymentProvider } from '../ports';

export const darajaProvider: PaymentProvider = new Proxy({} as PaymentProvider, {
  get() {
    throw new Error('daraja provider is implemented in Phase 3 Task 12');
  },
});
