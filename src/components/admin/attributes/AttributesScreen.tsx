'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AttributeEditor } from './AttributeEditor';
import { AttributeSetEditor } from './AttributeSetEditor';
import type { AdminAttributeDTO, AdminAttributeSetDTO } from '@/features/catalog/admin-queries';

export function AttributesScreen({
  attributes,
  sets,
}: {
  attributes: AdminAttributeDTO[];
  sets: AdminAttributeSetDTO[];
}) {
  const [editAttr, setEditAttr] = useState<AdminAttributeDTO | 'new' | null>(null);
  const [editSet, setEditSet] = useState<AdminAttributeSetDTO | 'new' | null>(null);
  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl">Attributes</h1>
      <Tabs defaultValue="attributes">
        <TabsList>
          <TabsTrigger value="attributes">Attributes</TabsTrigger>
          <TabsTrigger value="sets">Attribute sets</TabsTrigger>
        </TabsList>

        <TabsContent value="attributes" className="space-y-3 pt-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setEditAttr('new');
              }}
            >
              New attribute
            </Button>
          </div>
          <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
            {attributes.map((a) => (
              <li key={a.id} className="flex items-center gap-3 p-3 text-sm">
                <code className="font-mono">{a.key}</code>
                <span>{a.label.en}</span>
                <Badge variant="outline">{a.type}</Badge>
                {a.unit && <span className="text-ink-2 dark:text-on-dark-2">{a.unit}</span>}
                {a.isFilterable && <Badge variant="secondary">filterable</Badge>}
                {a.isComparable && <Badge variant="secondary">comparable</Badge>}
                <span className="text-ink-2 dark:text-on-dark-2">{a.options.length} option(s)</span>
                <Button
                  className="ml-auto"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditAttr(a);
                  }}
                >
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="sets" className="space-y-3 pt-4">
          <div className="flex justify-end">
            <Button
              onClick={() => {
                setEditSet('new');
              }}
            >
              New attribute set
            </Button>
          </div>
          <ul className="divide-y divide-hairline rounded-lg border border-hairline bg-card dark:divide-hairline-dark dark:border-hairline-dark">
            {sets.map((s) => (
              <li key={s.id} className="flex items-center gap-3 p-3 text-sm">
                <span className="font-medium">{s.name}</span>
                <span className="text-ink-2 dark:text-on-dark-2">
                  {s.items.length} attribute(s) · {s.categoryCount} category(ies)
                </span>
                <Button
                  className="ml-auto"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditSet(s);
                  }}
                >
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>

      {editAttr && (
        <AttributeEditor
          attribute={editAttr === 'new' ? null : editAttr}
          onClose={() => {
            setEditAttr(null);
          }}
        />
      )}
      {editSet && (
        <AttributeSetEditor
          set={editSet === 'new' ? null : editSet}
          attributes={attributes}
          onClose={() => {
            setEditSet(null);
          }}
        />
      )}
    </div>
  );
}
