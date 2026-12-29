import { describe, it, expect } from 'vitest';
import { buildVariantMatrix } from '@/components/admin/products/VariantMatrix';

describe('buildVariantMatrix', () => {
  it('produces the cartesian product in axis order', () => {
    expect(
      buildVariantMatrix([
        {
          key: 'color',
          label: { en: 'Colour', so: 'Midab' },
          values: [
            { value: 'black', label: { en: 'Black', so: 'Madow' } },
            { value: 'silver', label: { en: 'Silver', so: 'Cadaan' } },
          ],
        },
        {
          key: 'storage',
          label: { en: 'Storage', so: 'Kaydka' },
          values: [{ value: '128gb', label: { en: '128 GB', so: '128 GB' } }],
        },
      ]),
    ).toEqual([
      {
        options: [
          { key: 'color', value: 'black' },
          { key: 'storage', value: '128gb' },
        ],
      },
      {
        options: [
          { key: 'color', value: 'silver' },
          { key: 'storage', value: '128gb' },
        ],
      },
    ]);
  });
  it('returns one empty combination when there are no axes', () => {
    expect(buildVariantMatrix([])).toEqual([{ options: [] }]);
  });
});
