import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { generateOrderNumber, ORDER_NUMBER_RE, withUniqueOrderNumber } from '@/features/orders/order-number';

describe('generateOrderNumber', () => {
  it('matches HH-YYMMDD-XXXXX with base32 uppercase chars', () => {
    const n = generateOrderNumber(new Date('2026-09-10T12:00:00Z'));
    expect(n).toMatch(ORDER_NUMBER_RE);
    expect(n.startsWith('HH-260910-')).toBe(true);
    expect(n).toHaveLength(15);
  });
  it('uses the injected rng deterministically', () => {
    expect(generateOrderNumber(new Date('2026-01-02T00:00:00Z'), () => 0)).toBe('HH-260102-AAAAA');
  });
  it('produces distinct values', () => {
    const set = new Set(Array.from({ length: 500 }, () => generateOrderNumber()));
    expect(set.size).toBe(500);
  });
});

describe('withUniqueOrderNumber', () => {
  const dup = () =>
    new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
      meta: { target: ['orderNumber'] },
    });
  it('retries on P2002 for orderNumber and returns the result', async () => {
    const fn = vi.fn().mockRejectedValueOnce(dup()).mockResolvedValueOnce('ok');
    await expect(withUniqueOrderNumber(fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0]![0]).not.toBe(fn.mock.calls[1]![0]);
  });
  it('gives up after N attempts', async () => {
    const fn = vi.fn().mockRejectedValue(dup());
    await expect(withUniqueOrderNumber(fn, 3)).rejects.toThrow();
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it('does not retry other errors', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(withUniqueOrderNumber(fn)).rejects.toThrow('boom');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
