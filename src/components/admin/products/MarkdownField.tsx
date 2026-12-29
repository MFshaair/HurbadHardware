'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Markdown } from '@/components/ui/markdown';

export function MarkdownField({
  label,
  value,
  onChange,
  rows = 12,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => {
        setTab(v as 'write' | 'preview');
      }}
      className="space-y-2"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <TabsList>
          <TabsTrigger value="write">Write</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="write">
        <Textarea
          aria-label={label}
          rows={rows}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          className="font-mono text-sm"
        />
      </TabsContent>
      <TabsContent value="preview">
        <div className="rounded-md border border-hairline bg-card p-4 dark:border-hairline-dark">
          <Markdown>{value}</Markdown>
        </div>
      </TabsContent>
    </Tabs>
  );
}
