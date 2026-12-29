'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { adminUpsertCategory } from '@/features/catalog/admin-actions';
import type { AdminCategoryNode } from '@/features/catalog/admin-queries';
import { slugify } from '@/lib/utils';

export function CategoryEditor({
  node,
  parents,
  attributeSets,
  onClose,
}: {
  node: AdminCategoryNode | null;
  parents: AdminCategoryNode[];
  attributeSets: { id: string; name: string }[];
  onClose: () => void;
}) {
  const [slug, setSlug] = useState(node?.slug ?? '');
  const [nameEn, setNameEn] = useState(node?.nameEn ?? '');
  const [nameSo, setNameSo] = useState(node?.nameSo ?? '');
  const [descEn, setDescEn] = useState('');
  const [descSo, setDescSo] = useState('');
  const [parentId, setParentId] = useState(node?.parentId ?? '__root');
  const [attributeSetId, setAttributeSetId] = useState(node?.attributeSetId ?? '__none');
  const [iconName, setIconName] = useState(node?.iconName ?? '');
  const [isActive, setIsActive] = useState(node?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, startTransition] = useTransition();

  const submit = (): void => {
    startTransition(async () => {
      const res = await adminUpsertCategory({
        ...(node ? { id: node.id } : {}),
        slug,
        parentId: parentId === '__root' ? null : parentId,
        position: node?.position ?? 0,
        imageKey: node?.imageKey ?? null,
        iconName: iconName || null,
        isActive,
        attributeSetId: attributeSetId === '__none' ? null : attributeSetId,
        translations: [
          { locale: 'en', name: nameEn, description: descEn },
          { locale: 'so', name: nameSo, description: descSo },
        ],
      });
      if (!res.ok) {
        // See ProductEditor.tsx's save() for why both shapes are checked: Zod validation errors
        // put fieldErrors at the top level, this service's own AppError business-rule failures
        // put it inside error.meta instead.
        const meta = res.error.meta as { fieldErrors?: Record<string, string[]> } | undefined;
        setErrors(res.error.fieldErrors ?? meta?.fieldErrors ?? {});
        toast.error(res.error.message);
        return;
      }
      toast.success(`Category saved at ${res.data.path}`);
      onClose();
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{node ? `Edit ${node.nameEn}` : 'New category'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-sm">Name (EN)</span>
            <Input
              value={nameEn}
              onChange={(e) => {
                setNameEn(e.target.value);
                if (!node) setSlug(slugify(e.target.value));
              }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">Name (SO)</span>
            <Input
              value={nameSo}
              onChange={(e) => {
                setNameSo(e.target.value);
              }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">Slug</span>
            <Input
              value={slug}
              onChange={(e) => {
                setSlug(slugify(e.target.value));
              }}
            />
            {errors.slug && <span className="text-xs text-danger">{errors.slug.join(', ')}</span>}
          </label>
          <div className="space-y-1">
            <span className="text-sm">Parent</span>
            <Select value={parentId} onValueChange={setParentId}>
              <SelectTrigger aria-label="Parent category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__root">Top level</SelectItem>
                {parents
                  .filter((p) => p.id !== node?.id)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.path}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            {errors.parentId && <span className="text-xs text-danger">{errors.parentId.join(', ')}</span>}
          </div>
          <div className="space-y-1">
            <span className="text-sm">Attribute set</span>
            <Select value={attributeSetId} onValueChange={setAttributeSetId}>
              <SelectTrigger aria-label="Attribute set">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">None</SelectItem>
                {attributeSets.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="block space-y-1">
            <span className="text-sm">Lucide icon name</span>
            <Input
              value={iconName}
              onChange={(e) => {
                setIconName(e.target.value);
              }}
              placeholder="Smartphone"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">Description (EN)</span>
            <Textarea
              rows={3}
              value={descEn}
              onChange={(e) => {
                setDescEn(e.target.value);
              }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm">Description (SO)</span>
            <Textarea
              rows={3}
              value={descSo}
              onChange={(e) => {
                setDescSo(e.target.value);
              }}
            />
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={isActive} onCheckedChange={setIsActive} aria-label="Active" />
            <span className="text-sm">Active</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
