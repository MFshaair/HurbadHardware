export const PAGE_SIZE = 50;
export type SortDir = 'asc' | 'desc';
export interface TableParams<F extends string> {
  page: number;
  sort: { key: string; dir: SortDir } | null;
  filters: Partial<Record<F, string>>;
  q: string | null;
}

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

export function parseTableParams<F extends string>(
  sp: SP,
  opts: {
    sortKeys: readonly string[];
    filterKeys: readonly F[];
    defaultSort?: { key: string; dir: SortDir };
  },
): TableParams<F> {
  const pageRaw = Number.parseInt(first(sp.page) ?? '1', 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
  let sort = opts.defaultSort ?? null;
  const s = first(sp.sort);
  if (s) {
    const [key, dir] = s.split(':');
    if (key && opts.sortKeys.includes(key) && (dir === 'asc' || dir === 'desc')) sort = { key, dir };
  }
  const filters: Partial<Record<F, string>> = {};
  for (const k of opts.filterKeys) {
    const v = first(sp[k]);
    if (v !== undefined && v !== '') filters[k] = v;
  }
  const qRaw = first(sp.q)?.trim();
  return { page, sort, filters, q: qRaw === undefined || qRaw === '' ? null : qRaw };
}

export function buildTableHref(
  base: string,
  params: TableParams<string>,
  patch: Partial<{
    page: number;
    sort: string | null;
    q: string | null;
    filters: Record<string, string | null>;
  }>,
): string {
  const filters: Record<string, string | null | undefined> = {
    ...params.filters,
    ...(patch.filters ?? {}),
  };
  const filtersChanged = patch.filters !== undefined || patch.q !== undefined;
  const page = patch.page ?? (filtersChanged ? 1 : params.page);
  const sort =
    patch.sort === undefined ? (params.sort ? `${params.sort.key}:${params.sort.dir}` : null) : patch.sort;
  const q = patch.q === undefined ? params.q : patch.q;
  const usp = new URLSearchParams();
  if (page > 1) usp.set('page', String(page));
  if (sort) usp.set('sort', sort);
  if (q) usp.set('q', q);
  for (const [k, v] of Object.entries(filters)) if (v) usp.set(k, v);
  const qs = usp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function skipTake(page: number): { skip: number; take: number } {
  return { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE };
}
