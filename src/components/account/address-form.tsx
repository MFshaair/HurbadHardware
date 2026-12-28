'use client';

import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { z } from 'zod';
import type { CountryCode } from '@prisma/client';
import { COUNTRIES } from '@/lib/geo';
import { upsertAddressSchema } from '@/features/users/schemas';
import { upsertAddress } from '@/features/users/actions';
import type { AddressDTO } from '@/features/checkout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { PhoneInput } from '@/components/forms/phone-input';

type FormInput = z.input<typeof upsertAddressSchema>;
type FormOutput = z.infer<typeof upsertAddressSchema>;

const asNull = (v: string | null | undefined): string | null => (v === '' || v === undefined ? null : v);

export function AddressForm({
  address,
  zones,
  defaultCountry,
  onSaved,
}: {
  address?: AddressDTO;
  zones: { country: CountryCode; city: string }[];
  defaultCountry: CountryCode;
  onSaved: (list: AddressDTO[]) => void;
}) {
  const t = useTranslations('account.addresses');
  const tErrors = useTranslations('errors');
  const [pending, startTransition] = useTransition();
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(upsertAddressSchema),
    defaultValues: address
      ? {
          id: address.id,
          label: address.label,
          fullName: address.fullName,
          phone: address.phone,
          country: address.country,
          city: address.city,
          district: address.district,
          street: address.street,
          landmark: address.landmark,
          directions: address.directions,
          isDefault: address.isDefault,
        }
      : { country: defaultCountry, fullName: '', phone: '', city: '' },
  });
  const country = form.watch('country');
  const cities = zones.filter((z) => z.country === country);

  function onSubmit(values: FormOutput): void {
    startTransition(async () => {
      const res = await upsertAddress(values);
      if (res.ok) {
        onSaved(res.data);
        form.reset(values);
      } else {
        form.setError('root', { message: tErrors(res.error.code) });
      }
    });
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Field id="label" label={t('label')} error={form.formState.errors.label?.message}>
        <Input id="label" {...form.register('label', { setValueAs: asNull })} />
      </Field>
      <Field id="fullName" label={t('fullName')} error={form.formState.errors.fullName?.message}>
        <Input id="fullName" required {...form.register('fullName')} />
      </Field>
      <PhoneInput
        label={t('phone')}
        defaultCountry={country}
        onChange={({ e164 }) => {
          form.setValue('phone', e164 ?? '', { shouldValidate: true });
        }}
        name="phone"
        error={form.formState.errors.phone?.message}
      />
      <Field id="country" label={t('country')}>
        <select
          id="country"
          className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
          value={country}
          onChange={(e) => {
            form.setValue('country', e.target.value as CountryCode, { shouldDirty: true });
          }}
        >
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {t(`countries.${c}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id="city" label={t('city')} error={form.formState.errors.city?.message}>
        <select
          id="city"
          className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
          value={form.watch('city')}
          onChange={(e) => {
            form.setValue('city', e.target.value, { shouldDirty: true, shouldValidate: true });
          }}
        >
          <option value="">{t('cityPlaceholder')}</option>
          {cities.map((c) => (
            <option key={c.city} value={c.city}>
              {c.city}
            </option>
          ))}
        </select>
      </Field>
      <Field id="district" label={t('district')}>
        <Input id="district" {...form.register('district', { setValueAs: asNull })} />
      </Field>
      <Field id="street" label={t('street')}>
        <Input id="street" {...form.register('street', { setValueAs: asNull })} />
      </Field>
      <Field id="landmark" label={t('landmark')}>
        <Input id="landmark" {...form.register('landmark', { setValueAs: asNull })} />
      </Field>
      <Field id="directions" label={t('directions')}>
        <Textarea id="directions" rows={3} {...form.register('directions', { setValueAs: asNull })} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.watch('isDefault') ?? false}
          onCheckedChange={(v) => {
            form.setValue('isDefault', v === true);
          }}
        />
        {t('makeDefault')}
      </label>
      {form.formState.errors.root ? (
        <p role="alert" className="text-sm text-danger">
          {form.formState.errors.root.message}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? t('saving') : t('save')}
      </Button>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error !== undefined ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
