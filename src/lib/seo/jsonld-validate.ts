export interface JsonLdIssue {
  block: number;
  type: string;
  path: string;
  message: string;
}

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const typeOf = (v: unknown): string => (isObject(v) && typeof v['@type'] === 'string' ? v['@type'] : '');

function require_(
  block: number,
  type: string,
  obj: Json,
  path: string,
  issues: JsonLdIssue[],
  predicate: (v: unknown) => boolean = (v) => v !== undefined && v !== null && v !== '',
): void {
  const value = path.split('.').reduce<unknown>((acc, key) => (isObject(acc) ? acc[key] : undefined), obj);
  if (!predicate(value)) issues.push({ block, type, path, message: 'required' });
}

/**
 * Google Rich Results requires these fields on a product page (01-product-spec.md M8).
 * Checks against schema.org's Product shape (see the `schema-dts` package's `Product` type).
 */
function checkProduct(block: number, node: Json, issues: JsonLdIssue[]): void {
  for (const path of [
    'name',
    'image',
    'sku',
    'brand.name',
    'offers.priceCurrency',
    'offers.availability',
    'offers.url',
  ]) {
    require_(block, 'Product', node, path, issues);
  }
  const offers = isObject(node.offers) ? node.offers : {};
  if (typeof offers.price !== 'string' || !/^\d+(\.\d{1,2})?$/.test(offers.price)) {
    issues.push({ block, type: 'Product', path: 'offers.price', message: 'required' });
  }
  if (typeof offers.availability === 'string' && !offers.availability.startsWith('https://schema.org/')) {
    issues.push({
      block,
      type: 'Product',
      path: 'offers.availability',
      message: 'must be a https://schema.org/ enum url',
    });
  }
}

/** Checks against schema.org's BreadcrumbList shape (see `schema-dts`'s `BreadcrumbList` type). */
function checkBreadcrumbs(block: number, node: Json, issues: JsonLdIssue[]): void {
  const items = Array.isArray(node.itemListElement) ? node.itemListElement : [];
  if (items.length === 0) {
    issues.push({ block, type: 'BreadcrumbList', path: 'itemListElement', message: 'required' });
    return;
  }
  items.forEach((item: unknown, i: number) => {
    if (!isObject(item) || typeof item.position !== 'number' || typeof item.name !== 'string') {
      issues.push({
        block,
        type: 'BreadcrumbList',
        path: `itemListElement[${i}]`,
        message: 'needs position and name',
      });
    }
  });
}

/** Checks against schema.org's Organization shape (see `schema-dts`'s `Organization` type). */
function checkOrganization(block: number, node: Json, issues: JsonLdIssue[]): void {
  for (const path of ['name', 'url', 'logo']) require_(block, 'Organization', node, path, issues);
}

export function validateProductPageJsonLd(blocks: unknown[]): JsonLdIssue[] {
  const issues: JsonLdIssue[] = [];
  const seen = new Set<string>();

  blocks.forEach((raw, index) => {
    if (!isObject(raw)) {
      issues.push({ block: index, type: '', path: '@type', message: 'block is not an object' });
      return;
    }
    if (raw['@context'] !== 'https://schema.org') {
      issues.push({
        block: index,
        type: typeOf(raw),
        path: '@context',
        message: 'must be https://schema.org',
      });
    }
    const type = typeOf(raw);
    seen.add(type);
    if (type === 'Product') checkProduct(index, raw, issues);
    else if (type === 'BreadcrumbList') checkBreadcrumbs(index, raw, issues);
    else if (type === 'Organization') checkOrganization(index, raw, issues);
  });

  for (const required of ['Product', 'BreadcrumbList', 'Organization']) {
    if (!seen.has(required)) {
      issues.push({ block: -1, type: required, path: '@type', message: 'block missing from the page' });
    }
  }
  return issues;
}

const LD_SCRIPT = /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;

export function extractJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  for (const match of html.matchAll(LD_SCRIPT)) {
    try {
      blocks.push(JSON.parse(match[1] ?? '') as unknown);
    } catch {
      // A malformed block is reported by the caller as a missing type, not a crash.
    }
  }
  return blocks;
}
