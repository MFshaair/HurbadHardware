'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import type { FulfilmentType } from '@prisma/client';
import type { z } from 'zod';
import { saveCheckoutDelivery } from '@/features/checkout/actions';
import type { saveCheckoutDeliverySchema } from '@/features/checkout/schemas';
import type { AddressInput, CheckoutStateDTO } from '@/features/checkout';
import { useStore } from '@/components/layout/store-context';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { AddressForm } from './AddressForm';
import { PickupPicker } from './PickupPicker';

const NEW_ADDRESS = '__new__';

type DeliveryValues = z.infer<typeof saveCheckoutDeliverySchema>;

export function DeliveryStep({
  state,
  onSaved,
}: {
  state: CheckoutStateDTO;
  onSaved: (state: CheckoutStateDTO) => void;
}) {
  const t = useTranslations('checkout.delivery');
  const tc = useTranslations('checkout');
  const { country, userId } = useStore();
  const [mode, setMode] = useState<FulfilmentType>(state.session.fulfilmentType);
  const [addressChoice, setAddressChoice] = useState<string>(
    state.addresses.find((a) => a.isDefault)?.id ?? NEW_ADDRESS,
  );
  const [pickupId, setPickupId] = useState<string | null>(
    state.session.pickupWarehouseId ?? state.pickupLocations[0]?.id ?? null,
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The new-address form's name/phone default to what was already collected in step 1 — the
  // customer shouldn't have to retype them (real PhoneInput has no way to pre-fill its display,
  // but the untouched RHF field still submits this default). city/street/etc. stay blank since
  // they're genuinely new information for a new address.
  const newAddressDefaults: AddressInput = state.session.address ?? {
    fullName: state.session.contactName ?? '',
    phone: state.session.contactPhone ?? '',
    country,
    city: '',
    district: null,
    street: null,
    landmark: null,
    directions: null,
  };

  const submit = (input: DeliveryValues) => {
    setServerError(null);
    startTransition(async () => {
      const res = await saveCheckoutDelivery(input);
      if (res.ok) onSaved(res.data);
      else setServerError(res.error.message);
    });
  };

  const onContinue = () => {
    if (mode === 'PICKUP') {
      if (pickupId === null) return;
      submit({ fulfilmentType: 'PICKUP', pickupWarehouseId: pickupId });
      return;
    }
    if (addressChoice !== NEW_ADDRESS) submit({ fulfilmentType: 'DELIVERY', addressId: addressChoice });
    // the new-address branch submits through the AddressForm's own submit handler
    else document.querySelector<HTMLFormElement>('#checkout-address-form')?.requestSubmit();
  };

  return (
    <div className="space-y-5">
      <h3 className="sr-only">{t('title')}</h3>
      {serverError !== null && (
        <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-sm">
          {serverError}
        </p>
      )}

      <RadioGroup
        value={mode}
        onValueChange={(v) => {
          setMode(v as FulfilmentType);
        }}
        className="flex gap-3"
      >
        {(['DELIVERY', 'PICKUP'] as const).map((value) => (
          <label
            key={value}
            htmlFor={`ful-${value}`}
            className="flex flex-1 cursor-pointer items-center gap-2 rounded-lg border p-3"
          >
            <RadioGroupItem
              id={`ful-${value}`}
              value={value}
              aria-label={value === 'DELIVERY' ? t('delivery') : t('pickup')}
            />
            <span>{value === 'DELIVERY' ? t('delivery') : t('pickup')}</span>
          </label>
        ))}
      </RadioGroup>

      {mode === 'PICKUP' ? (
        <PickupPicker locations={state.pickupLocations} value={pickupId} onChange={setPickupId} />
      ) : (
        <div className="space-y-4">
          {state.addresses.length > 0 && (
            <RadioGroup value={addressChoice} onValueChange={setAddressChoice} className="space-y-2">
              <p className="text-sm font-medium">{t('savedAddresses')}</p>
              {state.addresses.map((a) => (
                <label
                  key={a.id}
                  htmlFor={`addr-${a.id}`}
                  className="flex cursor-pointer gap-3 rounded-lg border p-3"
                >
                  <RadioGroupItem id={`addr-${a.id}`} value={a.id} aria-label={`${a.fullName}, ${a.city}`} />
                  <span className="text-sm">
                    <span className="block font-medium">{a.fullName}</span>
                    <span className="block text-muted-foreground">
                      {[a.city, a.district, a.landmark].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </label>
              ))}
              <label
                htmlFor="addr-new"
                className="flex cursor-pointer items-center gap-3 rounded-lg border p-3"
              >
                <RadioGroupItem id="addr-new" value={NEW_ADDRESS} aria-label={t('newAddress')} />
                <span>{t('newAddress')}</span>
              </label>
            </RadioGroup>
          )}

          {addressChoice === NEW_ADDRESS && (
            <AddressForm
              formId="checkout-address-form"
              zones={state.zones}
              defaultValues={newAddressDefaults}
              country={country}
              showSaveToggle={userId !== null}
              onSubmit={(address: AddressInput) => {
                submit({ fulfilmentType: 'DELIVERY', address });
              }}
            />
          )}
        </div>
      )}

      <Button type="button" onClick={onContinue} disabled={pending}>
        {pending ? tc('saving') : t('submit')}
      </Button>
    </div>
  );
}
