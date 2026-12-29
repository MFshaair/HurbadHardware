import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth-rbac';
import { getAdminProduct, getProductEditorRefs } from '@/features/catalog/admin-queries';
import { ProductEditor } from '@/components/admin/products/ProductEditor';

export const dynamic = 'force-dynamic';

export default async function AdminProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('MANAGER');
  const { id } = await params;
  const [product, refs] = await Promise.all([getAdminProduct(id), getProductEditorRefs()]);
  if (!product) notFound();

  // Rebuild the axis definitions from the variants' self-describing `options` JSON.
  const axesByKey = new Map<
    string,
    { key: string; label: { en: string; so: string }; values: Map<string, { en: string; so: string }> }
  >();
  for (const v of product.variants) {
    for (const o of v.options) {
      const axis = axesByKey.get(o.key) ?? { key: o.key, label: { en: o.key, so: o.key }, values: new Map() };
      axis.values.set(o.value, o.label);
      axesByKey.set(o.key, axis);
    }
  }

  const attributeValues = Object.values(
    product.attributeValues.reduce<
      Record<
        string,
        {
          attributeId: string;
          optionIds: string[];
          valueText?: string;
          valueNumber?: number;
          valueBool?: boolean;
        }
      >
    >((acc, a) => {
      const entry = acc[a.attributeId] ?? { attributeId: a.attributeId, optionIds: [] };
      if (a.optionId) entry.optionIds.push(a.optionId);
      if (a.valueText !== null) entry.valueText = a.valueText;
      if (a.valueNumber !== null) entry.valueNumber = a.valueNumber;
      if (a.valueBool !== null) entry.valueBool = a.valueBool;
      acc[a.attributeId] = entry;
      return acc;
    }, {}),
  );

  return (
    <ProductEditor
      initial={{
        id: product.id,
        slug: product.slug,
        sku: product.sku,
        name: product.name,
        brandId: product.brandId,
        categoryId: product.categoryId,
        status: product.status,
        isFeatured: product.isFeatured,
        warrantyMonths: product.warrantyMonths,
        hasOfficialWarranty: product.hasOfficialWarranty,
        keywords: product.keywords,
        publishedAt: product.publishedAt,
        translations: product.translations,
        optionAxes: [...axesByKey.values()].map((a) => ({
          key: a.key,
          label: a.label,
          values: [...a.values.entries()].map(([value, label]) => ({ value, label })),
        })),
        variants: product.variants.map(({ stock: _stock, options, ...v }) => ({
          ...v,
          options: options.map((o) => ({ key: o.key, value: o.value })),
        })),
        media: product.media.map((m) => ({
          id: m.id,
          key: m.key,
          alt: m.alt ?? undefined,
          position: m.position,
          variantId: m.variantId,
        })),
        attributeValues,
      }}
      media={product.media}
      promotions={product.promotions}
      categories={refs.categories}
      brands={refs.brands}
      attributeSets={refs.attributeSets}
    />
  );
}
