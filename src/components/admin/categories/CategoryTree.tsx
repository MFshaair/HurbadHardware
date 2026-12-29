'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, GripVertical, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CategoryEditor } from './CategoryEditor';
import { adminMoveCategory } from '@/features/catalog/admin-actions';
import type { AdminCategoryNode } from '@/features/catalog/admin-queries';

const flatten = (n: AdminCategoryNode): AdminCategoryNode[] => [n, ...n.children.flatMap(flatten)];

export function CategoryTree({
  roots,
  attributeSets,
}: {
  roots: AdminCategoryNode[];
  attributeSets: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminCategoryNode | 'new' | null>(null);
  const [dragged, setDragged] = useState<AdminCategoryNode | null>(null);
  const [, startTransition] = useTransition();

  const move = (node: AdminCategoryNode, parentId: string | null, position: number): void => {
    startTransition(async () => {
      const res = await adminMoveCategory({ categoryId: node.id, parentId, position });
      if (res.ok) {
        toast.success(`Moved "${node.nameEn}" — ${res.data.rewritten} descendant path(s) rewritten`);
        router.refresh();
      } else toast.error(res.error.message);
    });
  };

  const renderNode = (node: AdminCategoryNode, siblings: AdminCategoryNode[], index: number) => (
    <li
      key={node.id}
      draggable
      onDragStart={() => {
        setDragged(node);
      }}
      onDragEnd={() => {
        setDragged(null);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDrop={(e) => {
        e.stopPropagation();
        if (dragged && dragged.id !== node.id) move(dragged, node.id, node.children.length);
      }}
    >
      <div className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-soft dark:hover:bg-night-3">
        <GripVertical size={14} className="cursor-grab text-ink-3 dark:text-on-dark-3" aria-hidden />
        {node.children.length > 0 && (
          <ChevronRight size={14} className="text-ink-3 dark:text-on-dark-3" aria-hidden />
        )}
        <span className="font-medium">{node.nameEn}</span>
        <span className="text-xs text-ink-2 dark:text-on-dark-2">{node.nameSo}</span>
        <code className="text-xs text-ink-3 dark:text-on-dark-3">{node.path}</code>
        {!node.isActive && <Badge variant="outline">Hidden</Badge>}
        <Badge variant="secondary">{node.productCount}</Badge>
        <div className="ml-auto flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Move ${node.nameEn} up`}
            disabled={index === 0}
            onClick={() => {
              move(node, node.parentId, index - 1);
            }}
          >
            ↑
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Move ${node.nameEn} down`}
            disabled={index === siblings.length - 1}
            onClick={() => {
              move(node, node.parentId, index + 1);
            }}
          >
            ↓
          </Button>
          {node.parentId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                move(node, null, 0);
              }}
            >
              To top level
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Edit ${node.nameEn}`}
            onClick={() => {
              setEditing(node);
            }}
          >
            <Pencil size={14} aria-hidden />
          </Button>
        </div>
      </div>
      {node.children.length > 0 && (
        <ul className="ml-6 border-l border-hairline pl-2 dark:border-hairline-dark">
          {node.children.map((c, i) => renderNode(c, node.children, i))}
        </ul>
      )}
    </li>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          onClick={() => {
            setEditing('new');
          }}
        >
          New category
        </Button>
      </div>
      <ul
        className="rounded-lg border border-hairline bg-card p-2 dark:border-hairline-dark"
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDrop={() => {
          if (dragged) move(dragged, null, roots.length);
        }}
      >
        {roots.map((r, i) => renderNode(r, roots, i))}
      </ul>
      {editing && (
        <CategoryEditor
          node={editing === 'new' ? null : editing}
          parents={roots.flatMap(flatten).filter((n) => n.depth < 2)}
          attributeSets={attributeSets}
          onClose={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
