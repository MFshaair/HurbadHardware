import { describe, it, expect } from 'vitest';
import { applyBuffer, FX_BUFFER_BPS } from '@/features/currency/service';

describe('applyBuffer', () => {
  it('is 3%', () => {
    expect(FX_BUFFER_BPS).toBe(300);
  });
  it('adds the buffer and formats with 8 decimals as a string', () => {
    expect(applyBuffer(129)).toBe('132.87000000');
    expect(applyBuffer(571.2)).toBe('588.33600000');
    expect(applyBuffer(3700)).toBe('3811.00000000');
  });
  it('uses fixed-point integer arithmetic (no float drift)', () => {
    expect(applyBuffer(0.1)).toBe('0.10300000');
  });
});
