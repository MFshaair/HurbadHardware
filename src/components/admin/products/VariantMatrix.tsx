'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import type { AdminProductInput } from '@/features/catalog/schemas';

export type OptionAxis = AdminProductInput['optionAxes'][number];
export type VariantDraft = AdminProductInput['variants'][number];

/** Cartesian product of the axis values, in axis order. */
export function buildVariantMatrix(axes: OptionAxis[]): { options: { key: string; value: string }[] }[] {
  return axes.reduce<{ options: { key: string; value: string }[] }[]>(
    (acc, axis) =>
      acc.flatMap((row) =>
        axis.values.map((v) => ({ options: [...row.options, { key: axis.key, value: v.value }] })),
      ),
    [{ options: [] }],
  );
}

const optionsKey = (options: { key: string; value: string }[]): string =>
  options.map((o) => `${o.key}=${o.value}`).join(';');

export function VariantMatrix({
  axes,
  variants,
  baseSku,
  onAxesChange,
  onVariantsChange,
}: {
  axes: OptionAxis[];
  variants: VariantDraft[];
  baseSku: string;
  onAxesChange: (axes: OptionAxis[]) => void;
  onVariantsChange: (variants: VariantDraft[]) => void;
}) {
  const patch = (index: number, next: Partial<VariantDraft>): void => {
    onVariantsChange(
      variants.map((v, i) =>
        i === index ? { ...v, ...next } : next.isDefault ? { ...v, isDefault: false } : v,
      ),
    );
  };

  const regenerate = (): void => {
    const byKey = new Map(variants.map((v) => [optionsKey(v.options), v]));
    const next = buildVariantMatrix(axes).map((combo, i) => {
      const existing = byKey.get(optionsKey(combo.options));
      if (existing) return { ...existing, options: combo.options, position: i };
      return {
        sku: `${baseSku}-${combo.options.map((o) => o.value.toUpperCase()).join('-') || 'STD'}`,
        options: combo.options,
        priceUsdCents: variants[0]?.priceUsdCents ?? 1000,
        compareAtUsdCents: null,
        costUsdCents: null,
        barcode: null,
        weightGrams: null,
        isDefault: false,
        isActive: true,
        position: i,
        lowStockThreshold: 3,
      } satisfies VariantDraft;
    });
    if (!next.some((v) => v.isDefault) && next[0]) next[0] = { ...next[0], isDefault: true };
    onVariantsChange(next);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg">Option axes</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onAxesChange([...axes, { key: '', label: { en: '', so: '' }, values: [] }]);
            }}
          >
            <Plus size={14} aria-hidden /> Add axis
          </Button>
        </div>
        {axes.map((axis, ai) => (
          <div
            key={ai}
            className="space-y-2 rounded-lg border border-hairline bg-card p-3 dark:border-hairline-dark"
          >
            <div className="grid gap-2 md:grid-cols-4">
              <Input
                aria-label={`Axis ${ai + 1} key`}
                placeholder="key (e.g. storage)"
                value={axis.key}
                onChange={(e) => {
                  onAxesChange(axes.map((a, i) => (i === ai ? { ...a, key: e.target.value } : a)));
                }}
              />
              <Input
                aria-label={`Axis ${ai + 1} English label`}
                placeholder="Label (EN)"
                value={axis.label.en}
                onChange={(e) => {
                  onAxesChange(
                    axes.map((a, i) => (i === ai ? { ...a, label: { ...a.label, en: e.target.value } } : a)),
                  );
                }}
              />
              <Input
                aria-label={`Axis ${ai + 1} Somali label`}
                placeholder="Label (SO)"
                value={axis.label.so}
                onChange={(e) => {
                  onAxesChange(
                    axes.map((a, i) => (i === ai ? { ...a, label: { ...a.label, so: e.target.value } } : a)),
                  );
                }}
              />
              <Button
                type="button"
                variant="ghost"
                className="text-danger"
                onClick={() => {
                  onAxesChange(axes.filter((_, i) => i !== ai));
                }}
              >
                <Trash2 size={14} aria-hidden /> Remove axis
              </Button>
            </div>
            <div className="space-y-2 pl-4">
              {axis.values.map((val, vi) => (
                <div key={vi} className="grid gap-2 md:grid-cols-4">
                  <Input
                    aria-label={`Axis ${ai + 1} value ${vi + 1}`}
                    placeholder="value (e.g. 256gb)"
                    value={val.value}
                    onChange={(e) => {
                      onAxesChange(
                        axes.map((a, i) =>
                          i === ai
                            ? {
                                ...a,
                                values: a.values.map((x, j) =>
                                  j === vi ? { ...x, value: e.target.value } : x,
                                ),
                              }
                            : a,
                        ),
                      );
                    }}
                  />
                  <Input
                    aria-label={`Axis ${ai + 1} value ${vi + 1} English label`}
                    placeholder="Label (EN)"
                    value={val.label.en}
                    onChange={(e) => {
                      onAxesChange(
                        axes.map((a, i) =>
                          i === ai
                            ? {
                                ...a,
                                values: a.values.map((x, j) =>
                                  j === vi ? { ...x, label: { ...x.label, en: e.target.value } } : x,
                                ),
                              }
                            : a,
                        ),
                      );
                    }}
                  />
                  <Input
                    aria-label={`Axis ${ai + 1} value ${vi + 1} Somali label`}
                    placeholder="Label (SO)"
                    value={val.label.so}
                    onChange={(e) => {
                      onAxesChange(
                        axes.map((a, i) =>
                          i === ai
                            ? {
                                ...a,
                                values: a.values.map((x, j) =>
                                  j === vi ? { ...x, label: { ...x.label, so: e.target.value } } : x,
                                ),
                              }
                            : a,
                        ),
                      );
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-danger"
                    onClick={() => {
                      onAxesChange(
                        axes.map((a, i) =>
                          i === ai ? { ...a, values: a.values.filter((_, j) => j !== vi) } : a,
                        ),
                      );
                    }}
                  >
                    Remove value
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onAxesChange(
                    axes.map((a, i) =>
                      i === ai
                        ? { ...a, values: [...a.values, { value: '', label: { en: '', so: '' } }] }
                        : a,
                    ),
                  );
                }}
              >
                <Plus size={14} aria-hidden /> Add value
              </Button>
            </div>
          </div>
        ))}
        <Button type="button" onClick={regenerate}>
          Regenerate variant matrix
        </Button>
      </section>

      <section className="space-y-2">
        <h3 className="font-display text-lg">Variants</h3>
        <div className="overflow-x-auto rounded-lg border border-hairline dark:border-hairline-dark">
          <table className="w-full text-sm">
            <thead className="bg-soft text-left dark:bg-night-3">
              <tr>
                <th className="p-2">Options</th>
                <th className="p-2">SKU</th>
                <th className="p-2">Price (USD ¢)</th>
                <th className="p-2">Compare at</th>
                <th className="p-2">Cost</th>
                <th className="p-2">Barcode</th>
                <th className="p-2">Weight (g)</th>
                <th className="p-2">Low-stock</th>
                <th className="p-2">Active</th>
                <th className="p-2">Default</th>
                <th className="p-2">Stock</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v, i) => (
                <tr
                  key={v.id ?? `${optionsKey(v.options)}-${i}`}
                  className="border-t border-hairline dark:border-hairline-dark"
                >
                  <td className="p-2 font-mono text-xs">{optionsKey(v.options) || '—'}</td>
                  <td className="p-2">
                    <Input
                      aria-label={`SKU for variant ${i + 1}`}
                      value={v.sku}
                      onChange={(e) => {
                        patch(i, { sku: e.target.value });
                      }}
                      className="w-32"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Price for variant ${i + 1}`}
                      type="number"
                      min={1}
                      value={v.priceUsdCents}
                      onChange={(e) => {
                        patch(i, { priceUsdCents: Number(e.target.value) });
                      }}
                      className="w-28"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Compare-at price for variant ${i + 1}`}
                      type="number"
                      value={v.compareAtUsdCents ?? ''}
                      onChange={(e) => {
                        patch(i, { compareAtUsdCents: e.target.value ? Number(e.target.value) : null });
                      }}
                      className="w-28"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Cost for variant ${i + 1}`}
                      type="number"
                      value={v.costUsdCents ?? ''}
                      onChange={(e) => {
                        patch(i, { costUsdCents: e.target.value ? Number(e.target.value) : null });
                      }}
                      className="w-28"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Barcode for variant ${i + 1}`}
                      value={v.barcode ?? ''}
                      onChange={(e) => {
                        patch(i, { barcode: e.target.value || null });
                      }}
                      className="w-32"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Weight for variant ${i + 1}`}
                      type="number"
                      value={v.weightGrams ?? ''}
                      onChange={(e) => {
                        patch(i, { weightGrams: e.target.value ? Number(e.target.value) : null });
                      }}
                      className="w-24"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Low-stock threshold for variant ${i + 1}`}
                      type="number"
                      min={0}
                      value={v.lowStockThreshold}
                      onChange={(e) => {
                        patch(i, { lowStockThreshold: Number(e.target.value) });
                      }}
                      className="w-20"
                    />
                  </td>
                  <td className="p-2">
                    <Switch
                      aria-label={`Active for variant ${i + 1}`}
                      checked={v.isActive}
                      onCheckedChange={(c) => {
                        patch(i, { isActive: c });
                      }}
                    />
                  </td>
                  <td className="p-2">
                    <Switch
                      aria-label={`Default for variant ${i + 1}`}
                      checked={v.isDefault}
                      onCheckedChange={(c) => {
                        if (c) patch(i, { isDefault: true });
                      }}
                    />
                  </td>
                  <td className="p-2 text-xs text-ink-2 dark:text-on-dark-2">
                    {v.id ? (
                      <a className="underline" href={`/admin/inventory?q=${encodeURIComponent(v.sku)}`}>
                        View stock
                      </a>
                    ) : (
                      'Save first'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
