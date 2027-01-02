import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSecrets } from '../../../scripts/check-secrets';

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'hh-secrets-'));
  for (const [name, content] of Object.entries(files)) {
    const full = join(dir, name);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return dir;
}

describe('checkSecrets', () => {
  it('finds a Stripe-style sk_ key', () => {
    expect(
      checkSecrets(fixture({ 'src/x.ts': `const k = '${'sk_live_51Hxxxxxx' + 'xxxxxxxxxxxxxxxxxx'}';` })).map(
        (f) => f.pattern,
      ),
    ).toContain('sk_');
  });

  it('finds a SendGrid SG. key', () => {
    const dir = fixture({
      'src/x.ts': `const k = '${'SG.aBcDeFgHiJkLmNoPqRsTuV.WxY' + 'z0123456789abcdefghijklmnopqrs'}';`,
    });
    expect(checkSecrets(dir).map((f) => f.pattern)).toContain('SG.');
  });

  it('finds a PEM block', () => {
    const dir = fixture({
      'src/x.ts': `${'-----BEGIN RSA ' + 'PRIVATE KEY-----'}\nMIIE...\n${'-----END RSA P' + 'RIVATE KEY-----'}`,
    });
    expect(checkSecrets(dir).map((f) => f.pattern)).toContain('-----BEGIN');
  });

  it('finds AWS/Supabase Storage, Twilio, Stripe and Anthropic key shapes', () => {
    const dir = fixture({
      'src/a.ts': `const id = '${'AKIAIOSFOD' + 'NN7EXAMPLE'}';`,
      'src/b.ts': `const sid = '${'ACdeadbeefdeadbee' + 'fdeadbeefdeadbeef'}';`,
      'src/c.ts': `const flw = '${'FLWSECK_TEST-0123456789' + 'abcdef0123456789abcdef-X'}';`,
      'src/d.ts': `const anth = '${'sk-ant-api03-AAAAAAAAAAAAA' + 'AAAAAAAAAAAAAAAAAAAAAAAAAAA'}';`,
    });
    expect(new Set(checkSecrets(dir).map((f) => f.pattern)).size).toBeGreaterThanOrEqual(3);
  });

  it('ignores .env.example placeholders and empty assignments', () => {
    const dir = fixture({ '.env.example': 'STRIPE_SECRET_KEY=\nTELEBIRR_PRIVATE_KEY=\nRESEND_API_KEY=\n' });
    expect(checkSecrets(dir)).toEqual([]);
  });

  it("ignores a localhost DB URL with embedded credentials (this project's own dev/test DB)", () => {
    const dir = fixture({
      '.env.example': 'DATABASE_URL=postgresql://hurbad:hurbad@localhost:5432/hurbad\n',
    });
    expect(checkSecrets(dir)).toEqual([]);
  });

  it('still flags a non-localhost URL with embedded credentials', () => {
    const dir = fixture({
      'src/x.ts': "const url = 'postgresql://admin:Sup3rSecret@db.example.com:5432/prod';", // check-secrets-allow
    });
    expect(checkSecrets(dir).map((f) => f.pattern)).toContain('url-credentials');
  });

  it('ignores documentation that names a pattern without a value', () => {
    const dir = fixture({
      'docs/specs/11-security.md': 'grep in CI for `sk_`, `SG.`, `-----BEGIN`.',
      'scripts/check-secrets.ts': 'const P = [/sk_/, /SG\\./];',
    });
    expect(checkSecrets(dir)).toEqual([]);
  });

  it('ignores lockfiles, node_modules and .next', () => {
    const dir = fixture({
      'pnpm-lock.yaml': `resolution: ${'sk_live_abcdefgh' + 'ijklmnopqrstuvwx'}`,
      'node_modules/pkg/i.js': `const k='${'sk_live_abcdefgh' + 'ijklmnopqrstuvwx'}';`,
      '.next/static/chunk.js': `const k='${'sk_live_abcdefgh' + 'ijklmnopqrstuvwx'}';`,
    });
    expect(checkSecrets(dir)).toEqual([]);
  });

  it('honours an inline allow comment', () => {
    const dir = fixture({
      'src/x.ts': "const sample = 'sk_test_placeholder_for_docs'; // check-secrets-allow",
    });
    expect(checkSecrets(dir)).toEqual([]);
  });

  it('reports file and line with a redacted excerpt — never the full secret', () => {
    const [finding] = checkSecrets(
      fixture({ 'src/x.ts': `\n\nconst k = '${'sk_live_51Hxxxxxx' + 'xxxxxxxxxxxxxxxxxx'}';` }),
    );
    expect(finding?.file).toBe('src/x.ts');
    expect(finding?.line).toBe(3);
    expect(finding?.excerpt).not.toContain('51Hxxxxxxxxxxxxxxxxxxxxxxxx');
    expect(finding?.excerpt).toContain('redacted');
  });
});
