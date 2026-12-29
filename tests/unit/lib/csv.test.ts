import { describe, it, expect } from 'vitest';
import { toCsv } from '@/lib/csv';

describe('toCsv', () => {
  it('writes a BOM, CRLF rows, and quotes commas, quotes and newlines', () => {
    const csv = toCsv(
      [
        { a: 'plain', b: 'has,comma', c: 'has"quote' },
        { a: 'line\nbreak', b: null, c: 42 },
      ],
      [
        { key: 'a', header: 'A' },
        { key: 'b', header: 'B' },
        { key: 'c', header: 'C' },
      ],
    );
    expect(csv).toBe('\uFEFFA,B,C\r\nplain,"has,comma","has""quote"\r\n"line\nbreak",,42\r\n');
  });
});
