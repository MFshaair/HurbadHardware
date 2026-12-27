'use client';

import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { CountryCode } from '@prisma/client';
import type { z } from 'zod';
import { addressInputSchema } from '@/features/checkout/schemas';
import type { AddressInput, ZoneDTO } from '@/features/checkout';
import { PhoneInput } from '@/components/forms/phone-input';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';

export interface AddressFormProps {
  zones: ZoneDTO[];
  defaultValues: AddressInput | null;
  country: CountryCode;
  showSaveToggle: boolean;
  formId: string;
  onSubmit: (address: AddressInput) => void;
}

const asNull = (v: string | null | undefined): string | null => (v === '' || v === undefined ? null : v);

type AddressFormValues = z.input<typeof addressInputSchema>;

export function AddressForm({
  zones,
  defaultValues,
  country,
  showSaveToggle,
  formId,
  onSubmit,
}: AddressFormProps) {
  const t = useTranslations('checkout.delivery');
  const tContact = useTranslations('checkout.contact');
  const form = useForm<AddressFormValues, unknown, AddressInput>({
    resolver: zodResolver(addressInputSchema),
    defaultValues: defaultValues ?? {
      fullName: '',
      phone: '',
      country,
      city: '',
      district: null,
      street: null,
      landmark: null,
      directions: null,
      saveToAddressBook: false,
    },
  });
  const city = form.watch('city');
  const zone = zones.find((z) => z.city === city) ?? null;

  return (
    <form id={formId} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <label htmlFor="addr-name" className="mb-1 block text-sm font-medium">
          {tContact('name')}
        </label>
        <Input id="addr-name" autoComplete="name" {...form.register('fullName')} />
        {form.formState.errors.fullName && (
          <p className="mt-1 text-sm text-destructive">{form.formState.errors.fullName.message}</p>
        )}
      </div>

      <PhoneInput
        label={tContact('phone')}
        defaultCountry={country}
        onChange={({ e164 }) => {
          form.setValue('phone', e164 ?? '', { shouldValidate: true });
        }}
        name="addr-phone"
      />

      <div>
        <label htmlFor="addr-city" className="mb-1 block text-sm font-medium">
          {t('city')}
        </label>
        <select
          id="addr-city"
          className="h-10 w-full rounded-md border bg-background px-3"
          {...form.register('city')}
        >
          <option value="">{t('cityPlaceholder')}</option>
          {zones.map((z) => (
            <option key={z.id} value={z.city}>
              {z.name}
            </option>
          ))}
        </select>
        {zone !== null && (
          <p className="mt-1 text-sm text-muted-foreground">
            {t('eta', { min: zone.etaMinDays, max: zone.etaMaxDays })}
          </p>
        )}
        {form.formState.errors.city && (
          <p className="mt-1 text-sm text-destructive">{form.formState.errors.city.message}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="addr-district" className="mb-1 block text-sm font-medium">
            {t('district')}
          </label>
          <Input id="addr-district" {...form.register('district', { setValueAs: asNull })} />
        </div>
        <div>
          <label htmlFor="addr-street" className="mb-1 block text-sm font-medium">
            {t('street')}
          </label>
          <Input
            id="addr-street"
            autoComplete="address-line1"
            {...form.register('street', { setValueAs: asNull })}
          />
        </div>
      </div>

      <div>
        <label htmlFor="addr-landmark" className="mb-1 block text-sm font-medium">
          {t('landmark')}
        </label>
        <Input
          id="addr-landmark"
          aria-describedby="addr-landmark-hint"
          {...form.register('landmark', { setValueAs: asNull })}
        />
        <p id="addr-landmark-hint" className="mt-1 text-sm text-muted-foreground">
          {t('landmarkHint')}
        </p>
      </div>

      <div>
        <label htmlFor="addr-directions" className="mb-1 block text-sm font-medium">
          {t('directions')}
        </label>
        <Textarea id="addr-directions" rows={2} {...form.register('directions', { setValueAs: asNull })} />
      </div>

      {showSaveToggle && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="addr-save"
            checked={form.watch('saveToAddressBook') === true}
            onCheckedChange={(v) => {
              form.setValue('saveToAddressBook', v === true);
            }}
          />
          <label htmlFor="addr-save" className="text-sm">
            {t('saveAddress')}
          </label>
        </div>
      )}
    </form>
  );
}
