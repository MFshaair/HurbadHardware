import { requireRole } from '@/lib/auth-rbac';
import { getProductEditorRefs } from '@/features/catalog/admin-queries';
import { ProductEditor } from '@/components/admin/products/ProductEditor';

export const dynamic = 'force-dynamic';

export default async function AdminNewProductPage() {
  await requireRole('MANAGER');
  const refs = await getProductEditorRefs();
  return (
    <ProductEditor
      initial={{
        slug: '',
        sku: '',
        name: '',
        brandId: null,
        categoryId: refs.categories[0]?.id ?? '',
        status: 'DRAFT',
        isFeatured: false,
        warrantyMonths: 12,
        hasOfficialWarranty: true,
        keywords: null,
        publishedAt: null,
        translations: [
          {
            locale: 'en',
            name: '',
            shortDescription: '',
            description: '',
            metaTitle: '',
            metaDescription: '',
          },
          {
            locale: 'so',
            name: '',
            shortDescription: '',
            description: '',
            metaTitle: '',
            metaDescription: '',
          },
        ],
        optionAxes: [],
        variants: [
          {
            sku: '',
            options: [],
            priceUsdCents: 1000,
            compareAtUsdCents: null,
            costUsdCents: null,
            barcode: null,
            weightGrams: null,
            isDefault: true,
            isActive: true,
            position: 0,
            lowStockThreshold: 3,
          },
        ],
        media: [],
        attributeValues: [],
      }}
      media={[]}
      promotions={[]}
      categories={refs.categories}
      brands={refs.brands}
      attributeSets={refs.attributeSets}
    />
  );
}
