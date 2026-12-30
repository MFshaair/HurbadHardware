import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';

describe('web app manifest', () => {
  const m = manifest();

  it('uses the brand identity from RECONCILIATION.md H3 (10-design-system.md §8)', () => {
    expect(m.name).toBe('Hurbad Hardware');
    expect(m.short_name).toBe('Hurbad');
    expect(m.theme_color).toBe('#ff7417');
    expect(m.background_color).toBe('#fbfaf6');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/');
    expect(m.scope).toBe('/');
    expect(m.orientation).toBe('portrait');
  });

  it('ships 192, 512 and a maskable 512 icon', () => {
    const icons = m.icons ?? [];
    expect(icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
    expect(icons.every((i) => i.type === 'image/png')).toBe(true);
    expect(icons.filter((i) => i.purpose === 'maskable')).toHaveLength(1);
    expect(icons[0]?.src).toBe('/icons/icon-192.png');
  });

  it('declares both languages and the shop categories', () => {
    expect(m.lang).toBe('en');
    expect(m.categories).toEqual(['shopping', 'business']);
  });
});
