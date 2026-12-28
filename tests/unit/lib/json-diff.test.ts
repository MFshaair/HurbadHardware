import { describe, it, expect } from 'vitest';
import { diffJson } from '@/lib/json-diff';

describe('diffJson', () => {
  it('reports changed, added and removed paths', () => {
    const rows = diffJson(
      { a: 1, b: { c: 'x', d: [1, 2] }, gone: true },
      { a: 2, b: { c: 'x', d: [1, 3, 4] }, added: 'n' },
    );
    expect(rows).toEqual([
      { path: 'a', before: 1, after: 2, kind: 'changed' },
      { path: 'b.d.1', before: 2, after: 3, kind: 'changed' },
      { path: 'b.d.2', before: undefined, after: 4, kind: 'added' },
      { path: 'gone', before: true, after: undefined, kind: 'removed' },
      { path: 'added', before: undefined, after: 'n', kind: 'added' },
    ]);
  });
  it('handles null before (create)', () => {
    expect(diffJson(null, { a: 1 })).toEqual([{ path: 'a', before: undefined, after: 1, kind: 'added' }]);
  });
});
