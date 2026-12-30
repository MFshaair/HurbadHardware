import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../..');

describe('pwa icons', () => {
  it.each(['public/icons/icon-192.png', 'public/icons/icon-512.png', 'public/icons/icon-maskable-512.png'])(
    '%s exists and is a non-empty PNG',
    (file) => {
      const path = resolve(root, file);
      expect(existsSync(path)).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(1000);
    },
  );
});
