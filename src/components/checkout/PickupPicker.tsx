'use client';

import { useTranslations } from 'next-intl';
import type { PickupDTO } from '@/features/checkout';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

export function PickupPicker({
  locations,
  value,
  onChange,
}: {
  locations: PickupDTO[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const t = useTranslations('checkout.delivery');
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t('pickupFree')}</p>
      <RadioGroup value={value ?? ''} onValueChange={onChange} className="space-y-2">
        {locations.map((location) => (
          <label
            key={location.id}
            htmlFor={`pickup-${location.id}`}
            className="flex cursor-pointer gap-3 rounded-lg border p-3"
          >
            <RadioGroupItem
              id={`pickup-${location.id}`}
              value={location.id}
              aria-label={`${location.name}, ${location.city}`}
            />
            <span>
              <span className="block font-medium">{location.name}</span>
              <span className="block text-sm text-muted-foreground">
                {[location.city, location.address].filter(Boolean).join(' · ')}
              </span>
              {location.hours !== null && (
                <span className="block text-sm text-muted-foreground">{`${t('pickupHours')}: ${location.hours}`}</span>
              )}
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
