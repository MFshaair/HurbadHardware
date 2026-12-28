export interface DiffRow {
  path: string;
  before: unknown;
  after: unknown;
  kind: 'added' | 'removed' | 'changed';
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

export function diffJson(before: unknown, after: unknown, base = ''): DiffRow[] {
  const rows: DiffRow[] = [];
  const b = isObj(before) ? before : {};
  const a = isObj(after) ? after : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  for (const k of keys) {
    const path = base ? `${base}.${k}` : k;
    const bv = b[k];
    const av = a[k];
    if (isObj(bv) && isObj(av)) {
      rows.push(...diffJson(bv, av, path));
      continue;
    }
    if (bv === undefined && av !== undefined)
      rows.push({ path, before: undefined, after: av, kind: 'added' });
    else if (bv !== undefined && av === undefined)
      rows.push({ path, before: bv, after: undefined, kind: 'removed' });
    else if (JSON.stringify(bv) !== JSON.stringify(av))
      rows.push({ path, before: bv, after: av, kind: 'changed' });
  }
  return rows;
}
