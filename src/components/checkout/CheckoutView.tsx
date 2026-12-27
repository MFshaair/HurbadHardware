'use client';

import { useState } from 'react';
import type { CheckoutStateDTO } from '@/features/checkout';
import { CheckoutStepper } from './CheckoutStepper';
import { OrderSummary } from './OrderSummary';
import { ContactStep } from './ContactStep';
import { DeliveryStep } from './DeliveryStep';

export function CheckoutView({ initialState }: { initialState: CheckoutStateDTO }) {
  const [state, setState] = useState(initialState);
  const [current, setCurrent] = useState<1 | 2 | 3 | 4>(initialState.session.step);

  const onSaved = (next: CheckoutStateDTO) => {
    setState(next);
    setCurrent(next.session.step);
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <CheckoutStepper current={current} completed={state.session.step - 1} onEdit={setCurrent}>
        {[
          <ContactStep key="contact" session={state.session} onSaved={onSaved} />,
          <DeliveryStep key="delivery" state={state} onSaved={onSaved} />,
          null,
          null,
        ]}
      </CheckoutStepper>
      <OrderSummary cart={state.cart} chargeTotal={state.session.chargeTotal} />
    </div>
  );
}
