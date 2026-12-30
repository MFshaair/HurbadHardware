'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { BannerEditor, type BannerDraft } from './BannerEditor';
import { CollectionEditor, type CollectionDraft } from './CollectionEditor';
import { ContentPageEditor, type ContentPageDraft } from './ContentPageEditor';

const EMPTY_BANNER: BannerDraft = {
  titleEn: '',
  titleSo: '',
  subtitleEn: null,
  subtitleSo: null,
  ctaLabelEn: null,
  ctaLabelSo: null,
  ctaHref: null,
  imageKey: '',
  imageUrl: null,
  mobileImageKey: null,
  mobileImageUrl: null,
  position: 0,
  startsAt: null,
  endsAt: null,
  isActive: true,
};
const EMPTY_COLLECTION: CollectionDraft = {
  slug: '',
  titleEn: '',
  titleSo: '',
  position: 0,
  isActive: true,
  productIds: [],
};
const EMPTY_PAGE: ContentPageDraft = {
  slug: '',
  titleEn: '',
  titleSo: '',
  bodyEn: '',
  bodySo: '',
  isPublished: false,
};

export function ContentScreen({
  banners,
  collections,
  pages,
  productOptions,
}: {
  banners: (BannerDraft & { id: string })[];
  collections: (CollectionDraft & { id: string })[];
  pages: (ContentPageDraft & { id: string })[];
  productOptions: { id: string; label: string }[];
}) {
  const [newBanner, setNewBanner] = useState(false);
  const [newCollection, setNewCollection] = useState(false);
  const [newPage, setNewPage] = useState(false);

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Content</h1>
      <Tabs defaultValue="banners">
        <TabsList>
          <TabsTrigger value="banners">Banners</TabsTrigger>
          <TabsTrigger value="collections">Collections</TabsTrigger>
          <TabsTrigger value="pages">Pages</TabsTrigger>
        </TabsList>

        <TabsContent value="banners" className="space-y-4 pt-4">
          <Button
            onClick={() => {
              setNewBanner((v) => !v);
            }}
          >
            {newBanner ? 'Cancel' : 'New banner'}
          </Button>
          {newBanner && (
            <BannerEditor
              initial={EMPTY_BANNER}
              onSaved={() => {
                setNewBanner(false);
              }}
            />
          )}
          {banners.map((b) => (
            <BannerEditor key={b.id} initial={b} />
          ))}
        </TabsContent>

        <TabsContent value="collections" className="space-y-4 pt-4">
          <Button
            onClick={() => {
              setNewCollection((v) => !v);
            }}
          >
            {newCollection ? 'Cancel' : 'New collection'}
          </Button>
          {newCollection && (
            <CollectionEditor
              initial={EMPTY_COLLECTION}
              productOptions={productOptions}
              onSaved={() => {
                setNewCollection(false);
              }}
            />
          )}
          {collections.map((c) => (
            <CollectionEditor key={c.id} initial={c} productOptions={productOptions} />
          ))}
        </TabsContent>

        <TabsContent value="pages" className="space-y-4 pt-4">
          <Button
            onClick={() => {
              setNewPage((v) => !v);
            }}
          >
            {newPage ? 'Cancel' : 'New page'}
          </Button>
          {newPage && (
            <ContentPageEditor
              initial={EMPTY_PAGE}
              onSaved={() => {
                setNewPage(false);
              }}
            />
          )}
          {pages.map((p) => (
            <ContentPageEditor key={p.id} initial={p} />
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
