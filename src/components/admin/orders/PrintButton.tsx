'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

export function PrintButton({ autoPrint = false }: { autoPrint?: boolean }) {
  useEffect(() => {
    if (autoPrint) window.print();
  }, [autoPrint]);
  return (
    <Button
      className="print:hidden"
      onClick={() => {
        window.print();
      }}
    >
      Print
    </Button>
  );
}
