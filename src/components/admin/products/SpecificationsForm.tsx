'use client';

import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { AdminProductInput } from '@/features/catalog/schemas';
import type { AttributeSetDef } from '@/features/catalog/admin-queries';

type Values = AdminProductInput['attributeValues'];

export function SpecificationsForm({
  set,
  values,
  onChange,
}: {
  set: AttributeSetDef | null;
  values: Values;
  onChange: (v: Values) => void;
}) {
  if (!set)
    return (
      <p className="text-sm text-ink-2 dark:text-on-dark-2">
        Pick a category with an attribute set to edit specifications.
      </p>
    );
  const byId = new Map(values.map((v) => [v.attributeId, v]));
  const put = (attributeId: string, next: Partial<Values[number]>): void => {
    const current = byId.get(attributeId) ?? { attributeId };
    onChange([...values.filter((v) => v.attributeId !== attributeId), { ...current, ...next }]);
  };
  const groups = [...new Set(set.attributes.map((a) => a.groupName))];

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group} className="space-y-3">
          <h3 className="font-display text-lg">{group}</h3>
          {set.attributes
            .filter((a) => a.groupName === group)
            .map(({ attribute: attr, isRequired }) => {
              const value = byId.get(attr.id);
              const label = `${attr.translations[0]?.label ?? attr.key}${attr.unit ? ` (${attr.unit})` : ''}${isRequired ? ' *' : ''}`;
              return (
                <div key={attr.id} className="grid items-center gap-2 md:grid-cols-[220px_1fr]">
                  <label className="text-sm" htmlFor={`attr-${attr.id}`}>
                    {label}
                  </label>
                  {attr.type === 'TEXT' && (
                    <Input
                      id={`attr-${attr.id}`}
                      value={value?.valueText ?? ''}
                      onChange={(e) => {
                        put(attr.id, { valueText: e.target.value });
                      }}
                    />
                  )}
                  {attr.type === 'NUMBER' && (
                    <Input
                      id={`attr-${attr.id}`}
                      type="number"
                      step="0.001"
                      value={value?.valueNumber ?? ''}
                      onChange={(e) => {
                        put(attr.id, { valueNumber: e.target.value ? Number(e.target.value) : undefined });
                      }}
                    />
                  )}
                  {attr.type === 'BOOLEAN' && (
                    <Switch
                      id={`attr-${attr.id}`}
                      checked={value?.valueBool ?? false}
                      onCheckedChange={(c) => {
                        put(attr.id, { valueBool: c });
                      }}
                    />
                  )}
                  {attr.type === 'SELECT' && (
                    <Select
                      value={value?.optionIds?.[0] ?? ''}
                      onValueChange={(v) => {
                        put(attr.id, { optionIds: [v] });
                      }}
                    >
                      <SelectTrigger id={`attr-${attr.id}`}>
                        <SelectValue placeholder="Choose" />
                      </SelectTrigger>
                      <SelectContent>
                        {attr.options.map((o) => (
                          <SelectItem key={o.id} value={o.id}>
                            {o.translations[0]?.label ?? o.value}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {attr.type === 'MULTI' && (
                    <div className="flex flex-wrap gap-3">
                      {attr.options.map((o) => (
                        <label key={o.id} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={value?.optionIds?.includes(o.id) ?? false}
                            aria-label={o.translations[0]?.label ?? o.value}
                            onCheckedChange={(c) => {
                              put(attr.id, {
                                optionIds: c
                                  ? [...(value?.optionIds ?? []), o.id]
                                  : (value?.optionIds ?? []).filter((x) => x !== o.id),
                              });
                            }}
                          />
                          {o.translations[0]?.label ?? o.value}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </section>
      ))}
    </div>
  );
}
