'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MarkdownField } from './MarkdownField';
import { VariantMatrix } from './VariantMatrix';
import { SpecificationsForm } from './SpecificationsForm';
import { ProductPromotionsTab, type ProductPromotionRow } from './ProductPromotionsTab';
import { MediaUploader, type MediaItem } from '@/components/admin/media/MediaUploader';
import { UnsavedChangesGuard } from '@/components/admin/forms/UnsavedChangesGuard';
import { adminArchiveProduct, adminUpsertProduct } from '@/features/catalog/admin-actions';
import type { AdminProductInput } from '@/features/catalog/schemas';
import type { AttributeSetDef } from '@/features/catalog/admin-queries';
import { slugify } from '@/lib/utils';

export interface ProductEditorProps {
  initial: AdminProductInput & { publishedAt: string | null };
  media: MediaItem[];
  promotions: ProductPromotionRow[];
  categories: { id: string; path: string; attributeSetId: string | null }[];
  brands: { id: string; name: string }[];
  attributeSets: AttributeSetDef[];
}

export function ProductEditor({
  initial,
  media,
  promotions,
  categories,
  brands,
  attributeSets,
}: ProductEditorProps) {
  const router = useRouter();
  const [form, setForm] = useState<AdminProductInput>(initial);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>(media);
  const [dirty, setDirty] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof AdminProductInput>(key: K, value: AdminProductInput[K]): void => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };
  const setTranslation = (
    locale: 'en' | 'so',
    patch: Partial<AdminProductInput['translations'][number]>,
  ): void => {
    set(
      'translations',
      form.translations.map((t) => (t.locale === locale ? { ...t, ...patch } : t)),
    );
  };
  const en = form.translations.find((t) => t.locale === 'en');
  const so = form.translations.find((t) => t.locale === 'so');
  const savedVariantOptions = form.variants.flatMap((v) => (v.id ? [{ id: v.id, label: v.sku }] : []));
  const attributeSet = useMemo(() => {
    const setId = categories.find((c) => c.id === form.categoryId)?.attributeSetId ?? null;
    return attributeSets.find((s) => s.id === setId) ?? null;
  }, [form.categoryId, categories, attributeSets]);
  const slugLocked = initial.publishedAt !== null;

  const save = (): void => {
    startTransition(async () => {
      const payload: AdminProductInput = {
        ...form,
        media: mediaItems.map((m, i) => ({
          id: m.id,
          key: m.key,
          alt: m.alt ?? undefined,
          position: i,
          variantId: m.variantId,
        })),
      };
      const res = await adminUpsertProduct(payload);
      if (!res.ok) {
        // Zod schema failures put fieldErrors at the top level; this service's own thrown
        // AppError business-rule failures (two defaults, locked slug, missing required
        // attributes) put it inside error.meta instead — createAction's two error paths don't
        // share one shape, confirmed by reading action.ts's catch block, so this reads both.
        const meta = res.error.meta as { fieldErrors?: Record<string, string[]> } | undefined;
        setFieldErrors(res.error.fieldErrors ?? meta?.fieldErrors ?? {});
        toast.error(res.error.message);
        return;
      }
      setFieldErrors({});
      setDirty(false);
      toast.success('Product saved');
      if (form.id) router.refresh();
      else router.push(`/admin/products/${res.data.id}`);
    });
  };

  const archive = (): void => {
    const productId = form.id;
    if (!productId || !window.confirm(`Archive "${form.name}"? It will disappear from the storefront.`))
      return;
    startTransition(async () => {
      const res = await adminArchiveProduct({ productId });
      if (res.ok) {
        toast.success('Product archived');
        router.push('/admin/products');
      } else toast.error(res.error.message);
    });
  };

  const Err = ({ name }: { name: string }) =>
    fieldErrors[name]?.length ? <p className="text-xs text-danger">{fieldErrors[name].join(', ')}</p> : null;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4"
    >
      <UnsavedChangesGuard dirty={dirty} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl">{form.id ? form.name : 'New product'}</h1>
        <div className="flex gap-2">
          {form.id && (
            <Button type="button" variant="outline" onClick={archive}>
              Archive
            </Button>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>

      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="variants">Variants</TabsTrigger>
          <TabsTrigger value="media" disabled={!form.id}>
            Media
          </TabsTrigger>
          <TabsTrigger value="specs">Specifications</TabsTrigger>
          <TabsTrigger value="promotions" disabled={!form.id}>
            Promotions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="grid gap-4 pt-4 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-sm">Name (EN)</span>
            <Input
              value={form.name}
              onChange={(e) => {
                setForm((f) => ({
                  ...f,
                  name: e.target.value,
                  translations: f.translations.map((t) =>
                    t.locale === 'en' ? { ...t, name: e.target.value } : t,
                  ),
                  ...(f.id ? {} : { slug: slugify(e.target.value) }),
                }));
                setDirty(true);
              }}
            />
            <Err name="name" />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Name (SO)</span>
            <Input
              value={so?.name ?? ''}
              onChange={(e) => {
                setTranslation('so', { name: e.target.value });
              }}
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Slug{slugLocked ? ' (locked after publishing)' : ''}</span>
            <Input
              value={form.slug}
              disabled={slugLocked}
              onChange={(e) => {
                set('slug', slugify(e.target.value));
              }}
            />
            <Err name="slug" />
          </label>
          <label className="space-y-1">
            <span className="text-sm">Parent SKU</span>
            <Input
              value={form.sku}
              onChange={(e) => {
                set('sku', e.target.value);
              }}
            />
            <Err name="sku" />
          </label>
          <div className="space-y-1">
            <span className="text-sm">Brand</span>
            <Select
              value={form.brandId ?? '__none'}
              onValueChange={(v) => {
                set('brandId', v === '__none' ? null : v);
              }}
            >
              <SelectTrigger aria-label="Brand">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">No brand</SelectItem>
                {brands.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <span className="text-sm">Category (sets the attribute set)</span>
            <Select
              value={form.categoryId}
              onValueChange={(v) => {
                set('categoryId', v);
              }}
            >
              <SelectTrigger aria-label="Category">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.path}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Err name="categoryId" />
          </div>
          <div className="space-y-1">
            <span className="text-sm">Status</span>
            <Select
              value={form.status}
              onValueChange={(v) => {
                set('status', v as AdminProductInput['status']);
              }}
            >
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DRAFT">Draft</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="ARCHIVED">Archived</SelectItem>
              </SelectContent>
            </Select>
            <Err name="attributeValues" />
          </div>
          <label className="space-y-1">
            <span className="text-sm">Warranty months</span>
            <Input
              type="number"
              min={0}
              value={form.warrantyMonths}
              onChange={(e) => {
                set('warrantyMonths', Number(e.target.value));
              }}
            />
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.hasOfficialWarranty}
              onCheckedChange={(c) => {
                set('hasOfficialWarranty', c);
              }}
              aria-label="Official warranty"
            />
            <span className="text-sm">Official warranty</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.isFeatured}
              onCheckedChange={(c) => {
                set('isFeatured', c);
              }}
              aria-label="Featured"
            />
            <span className="text-sm">Featured</span>
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-sm">Extra search keywords</span>
            <Input
              value={form.keywords ?? ''}
              onChange={(e) => {
                set('keywords', e.target.value || null);
              }}
            />
          </label>
        </TabsContent>

        <TabsContent value="content" className="space-y-6 pt-4">
          {(['en', 'so'] as const).map((locale) => {
            const t = locale === 'en' ? en : so;
            return (
              <section
                key={locale}
                className="space-y-3 rounded-lg border border-hairline bg-card p-4 dark:border-hairline-dark"
              >
                <h3 className="font-display text-lg">{locale === 'en' ? 'English' : 'Somali'}</h3>
                <label className="block space-y-1">
                  <span className="text-sm">Short description ({locale.toUpperCase()})</span>
                  <Input
                    value={t?.shortDescription ?? ''}
                    onChange={(e) => {
                      setTranslation(locale, { shortDescription: e.target.value });
                    }}
                  />
                </label>
                <MarkdownField
                  label={`Description (${locale.toUpperCase()})`}
                  value={t?.description ?? ''}
                  onChange={(v) => {
                    setTranslation(locale, { description: v });
                  }}
                />
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-sm">SEO title ({locale.toUpperCase()})</span>
                    <Input
                      maxLength={70}
                      value={t?.metaTitle ?? ''}
                      onChange={(e) => {
                        setTranslation(locale, { metaTitle: e.target.value });
                      }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-sm">SEO description ({locale.toUpperCase()})</span>
                    <Input
                      maxLength={160}
                      value={t?.metaDescription ?? ''}
                      onChange={(e) => {
                        setTranslation(locale, { metaDescription: e.target.value });
                      }}
                    />
                  </label>
                </div>
              </section>
            );
          })}
        </TabsContent>

        <TabsContent value="variants" className="pt-4">
          <VariantMatrix
            axes={form.optionAxes}
            variants={form.variants}
            baseSku={form.sku}
            onAxesChange={(axes) => {
              set('optionAxes', axes);
            }}
            onVariantsChange={(variants) => {
              set('variants', variants);
            }}
          />
          <Err name="variants" />
        </TabsContent>

        <TabsContent value="media" className="pt-4">
          {form.id && (
            <MediaUploader
              productId={form.id}
              items={mediaItems}
              onItemsChange={(next) => {
                setMediaItems(next);
                setDirty(true);
              }}
              variants={savedVariantOptions}
            />
          )}
        </TabsContent>

        <TabsContent value="specs" className="pt-4">
          <SpecificationsForm
            set={attributeSet}
            values={form.attributeValues}
            onChange={(v) => {
              set('attributeValues', v);
            }}
          />
        </TabsContent>

        <TabsContent value="promotions" className="pt-4">
          {form.id && (
            <ProductPromotionsTab
              productId={form.id}
              promotions={promotions}
              variants={savedVariantOptions}
            />
          )}
        </TabsContent>
      </Tabs>
    </form>
  );
}
