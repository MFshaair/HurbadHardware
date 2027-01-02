import { extractJsonLdBlocks, validateProductPageJsonLd } from '../src/lib/seo/jsonld-validate';

const base = process.env.CHECK_BASE_URL ?? 'http://localhost:3000';
const slug = process.env.CHECK_PRODUCT_SLUG ?? 'samsung-galaxy-s25-256gb';

async function main(): Promise<void> {
  const url = `${base}/en/p/${slug}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`validate:jsonld — ${url} returned ${res.status}`);
    process.exit(1);
  }
  const blocks = extractJsonLdBlocks(await res.text());
  const issues = validateProductPageJsonLd(blocks);

  console.log(`validate:jsonld — ${url}: ${blocks.length} JSON-LD block(s), ${issues.length} issue(s)`);
  for (const issue of issues) console.error(`  [${issue.type}] ${issue.path}: ${issue.message}`);
  process.exit(issues.length === 0 ? 0 : 1);
}

void main();
