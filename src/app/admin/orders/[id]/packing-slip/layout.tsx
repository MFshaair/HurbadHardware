import type { ReactNode } from 'react';
import './print.css';

/**
 * A nested layout can't opt out of its parent AdminLayout's chrome — that chrome is instead made
 * print:hidden there. This layout only brings in print.css (the @page rule and the print:hidden
 * helper) and a plain white canvas so the slip renders cleanly on screen too.
 */
export default function PackingSlipLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-white">{children}</div>;
}
