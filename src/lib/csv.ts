/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Somali text and currency symbols correctly. */
export function toCsv(
  rows: Record<string, string | number | null>[],
  columns: { key: string; header: string }[],
): string {
  const escape = (value: string | number | null): string => {
    if (value === null) return '';
    const s = String(value);
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const header = columns.map((c) => escape(c.header)).join(',');
  const body = rows.map((row) => columns.map((c) => escape(row[c.key] ?? null)).join(','));
  return `\uFEFF${[header, ...body].join('\r\n')}\r\n`;
}
