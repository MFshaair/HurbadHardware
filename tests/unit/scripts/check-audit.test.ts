import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkAudit } from '../../../scripts/check-audit';

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'hh-audit-'));
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return dir;
}

const withAudit = `
export const adminUpsertBrand = createAction({
  schema: brandSchema,
  auth: 'manager',
  audit: { entityType: 'Brand', action: 'UPDATE', entityId: (_i, o) => o.id },
  handler: async () => ({ id: '1' }),
});
`;
const withoutAudit = `
export const adminBlockCustomer = createAction({
  schema: blockSchema,
  auth: 'admin',
  handler: async () => ({ id: '1' }),
});
`;
const publicAction = `export const addToCart = createAction({ schema: addSchema, auth: 'public', handler: async () => ({}) });`;
const readOnly = `export const adminGetDashboard = createAction({ schema: emptySchema, auth: 'staff', handler: async () => ({}) });`;

describe('checkAudit', () => {
  it('accepts a staff+ action that sets audit', () => {
    expect(checkAudit(fixture({ 'src/features/catalog/admin-actions.ts': withAudit }))).toEqual([]);
  });

  it('flags a staff+ action without audit', () => {
    const findings = checkAudit(fixture({ 'src/features/users/admin-actions.ts': withoutAudit }));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ action: 'adminBlockCustomer', auth: 'admin' });
  });

  it('ignores public and user-level actions', () => {
    expect(checkAudit(fixture({ 'src/features/cart/actions.ts': publicAction }))).toEqual([]);
  });

  it('accepts allowlisted read-only staff actions', () => {
    expect(checkAudit(fixture({ 'src/features/admin/admin-actions.ts': readOnly }))).toEqual([]);
  });

  it('reports file and line of the offender', () => {
    const findings = checkAudit(fixture({ 'src/features/users/admin-actions.ts': `\n\n${withoutAudit}` }));
    expect(findings[0]?.file).toBe('src/features/users/admin-actions.ts');
    expect(findings[0]?.line).toBeGreaterThan(1);
  });

  it('flags an admin-prefixed action even when auth is user', () => {
    const src = `export const adminSneaky = createAction({ schema: s, auth: 'user', handler: async () => ({}) });`;
    expect(checkAudit(fixture({ 'src/features/x/admin-actions.ts': src }))[0]?.reason).toContain(
      'admin-prefixed',
    );
  });
});
