import { Badge } from '@/components/ui/badge';
import type { AdminSettingsDTO } from '@/features/admin/settings-queries';

export function NotificationsPanel({ templates }: { templates: AdminSettingsDTO['templates'] }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2 dark:text-on-dark-2">
        Read-only. WhatsApp templates are configured by setting the listed environment variable to the
        approved Twilio Content SID.
      </p>
      <table className="w-full text-sm">
        <thead className="text-left text-ink-2 dark:text-on-dark-2">
          <tr>
            <th className="py-2">Template</th>
            <th>WhatsApp env var</th>
            <th>WhatsApp</th>
            <th>Email</th>
          </tr>
        </thead>
        <tbody>
          {templates.map((t) => (
            <tr key={t.key} className="border-t border-hairline dark:border-hairline-dark">
              <td className="py-2 font-mono text-xs">{t.key}</td>
              <td className="font-mono text-xs text-ink-2 dark:text-on-dark-2">{t.whatsappEnvVar ?? '—'}</td>
              <td>
                {t.whatsappConfigured === null ? (
                  <span className="text-ink-3 dark:text-on-dark-3">n/a</span>
                ) : t.whatsappConfigured ? (
                  <Badge className="bg-success text-white">configured</Badge>
                ) : (
                  <Badge variant="destructive">missing</Badge>
                )}
              </td>
              <td>
                {t.hasEmail ? (
                  <Badge variant="secondary">yes</Badge>
                ) : (
                  <span className="text-ink-3 dark:text-on-dark-3">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
