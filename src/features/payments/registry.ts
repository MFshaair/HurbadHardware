import type { PaymentMethod, PaymentProviderName } from '@prisma/client';
import { isFakeMode } from '@/lib/env';
import { fakePaymentProvider } from '@tests/fakes/fake-payment-provider';
import type { PaymentProvider } from './ports';
import { codProvider } from './providers/cod';
import { darajaProvider } from './providers/daraja';
import { stripeProvider } from './providers/stripe';
import { telebirrProvider } from './providers/telebirr';
import { waafipayProvider } from './providers/waafipay';

const METHOD_PROVIDER: Record<PaymentMethod, PaymentProviderName> = {
  EVC_PLUS: 'WAAFIPAY',
  EDAHAB: 'WAAFIPAY',
  MPESA: 'DARAJA',
  TELEBIRR: 'TELEBIRR',
  CARD: 'STRIPE',
  COD: 'INTERNAL',
};

export function providerNameForMethod(method: PaymentMethod): PaymentProviderName {
  return METHOD_PROVIDER[method];
}

export function getProvider(name: PaymentProviderName): PaymentProvider {
  if (isFakeMode()) return fakePaymentProvider;
  switch (name) {
    case 'WAAFIPAY':
      return waafipayProvider;
    case 'DARAJA':
      return darajaProvider;
    case 'TELEBIRR':
      return telebirrProvider;
    case 'STRIPE':
      return stripeProvider;
    case 'INTERNAL':
      return codProvider;
  }
}

export function getProviderForMethod(method: PaymentMethod): PaymentProvider {
  return getProvider(providerNameForMethod(method));
}
