'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { LoyaltySummaryDTO } from '@/features/loyalty';
import { formatMoney, type Locale } from '@/lib/money';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/layout/empty-state';

export function LoyaltyLedger({ summary }: { summary: LoyaltySummaryDTO }) {
  const t = useTranslations('account.loyalty');
  const format = useFormatter();
  const locale = useLocale() as Locale;

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark">
        <p className="text-sm text-ink-2 dark:text-on-dark-2">{t('balance')}</p>
        <p className="font-display text-4xl font-bold">{summary.balance}</p>
        <p className="mt-1 text-sm text-ink-2 dark:text-on-dark-2">
          {/* 100 points = USD 1 (A8) ⇒ 1 point = 1 USD cent, so the balance is already a cent amount. */}
          {t('worth', {
            value: formatMoney({ amount: summary.balance, currency: 'USD' }, locale),
          })}
        </p>
        {summary.expiringSoon.map((e) => (
          <p key={e.at} className="mt-2 text-sm text-warning">
            {t('expiring', {
              points: e.points,
              date: format.dateTime(new Date(e.at), { dateStyle: 'medium', timeZone: 'Africa/Nairobi' }),
            })}
          </p>
        ))}
      </div>

      {summary.ledger.length === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyBody')} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('date')}</TableHead>
              <TableHead>{t('activity')}</TableHead>
              <TableHead className="text-end">{t('points')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.ledger.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  {format.dateTime(new Date(row.createdAt), {
                    dateStyle: 'medium',
                    timeZone: 'Africa/Nairobi',
                  })}
                </TableCell>
                <TableCell>
                  {t(`type.${row.type}`)}
                  {row.orderNumber !== null ? (
                    <span className="ms-2 font-mono text-xs text-ink-3 dark:text-on-dark-3">
                      {row.orderNumber}
                    </span>
                  ) : null}
                  {row.note !== null ? (
                    <span className="ms-2 text-xs text-ink-3 dark:text-on-dark-3">{row.note}</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-end font-medium">
                  {row.points > 0 ? `+${row.points}` : row.points < 0 ? `−${Math.abs(row.points)}` : '0'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
