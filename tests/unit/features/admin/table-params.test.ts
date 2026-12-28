import { describe, it, expect } from 'vitest';
import { parseTableParams, buildTableHref, skipTake } from '@/features/admin/table-params';

describe('table-params', () => {
  const opts = {
    sortKeys: ['createdAt', 'total'],
    filterKeys: ['status', 'country'] as const,
    defaultSort: { key: 'createdAt', dir: 'desc' as const },
  };
  it('parses defaults', () => {
    expect(parseTableParams({}, opts)).toEqual({
      page: 1,
      sort: { key: 'createdAt', dir: 'desc' },
      filters: {},
      q: null,
    });
  });
  it('parses page/sort/filters/q and drops unknown sort keys', () => {
    const p = parseTableParams(
      { page: '3', sort: 'total:asc', status: 'CONFIRMED', country: 'KE', q: ' ali ', nope: 'x' },
      opts,
    );
    expect(p).toEqual({
      page: 3,
      sort: { key: 'total', dir: 'asc' },
      filters: { status: 'CONFIRMED', country: 'KE' },
      q: 'ali',
    });
    expect(parseTableParams({ sort: 'hack:asc' }, opts).sort).toEqual(opts.defaultSort);
    expect(parseTableParams({ page: '-4' }, opts).page).toBe(1);
  });
  it('builds hrefs and resets page on filter change', () => {
    const p = parseTableParams({ page: '2', status: 'CONFIRMED' }, opts);
    expect(buildTableHref('/admin/orders', p, { filters: { country: 'SO' } })).toBe(
      '/admin/orders?sort=createdAt%3Adesc&status=CONFIRMED&country=SO',
    );
    expect(buildTableHref('/admin/orders', p, { page: 3 })).toBe(
      '/admin/orders?page=3&sort=createdAt%3Adesc&status=CONFIRMED',
    );
  });
  it('skipTake', () => {
    expect(skipTake(3)).toEqual({ skip: 100, take: 50 });
  });
});
