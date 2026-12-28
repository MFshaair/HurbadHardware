import { diffJson } from '@/lib/json-diff';
import { cn } from '@/lib/utils';

export function JsonDiff({ before, after }: { before: unknown; after: unknown }) {
  const rows = diffJson(before, after);
  if (rows.length === 0)
    return <p className="text-sm text-ink-2 dark:text-on-dark-2">No field changes recorded.</p>;
  return (
    <table className="w-full font-mono text-xs">
      <thead>
        <tr className="text-left text-ink-2 dark:text-on-dark-2">
          <th className="py-1 pr-2">Field</th>
          <th className="py-1 pr-2">Before</th>
          <th className="py-1">After</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.path}
            className={cn(
              'border-t border-hairline dark:border-hairline-dark',
              r.kind === 'added' && 'bg-success-soft/40',
              r.kind === 'removed' && 'bg-danger-soft/40',
            )}
          >
            <td className="py-1 pr-2 align-top">{r.path}</td>
            <td className="py-1 pr-2 align-top whitespace-pre-wrap text-danger">
              {r.before === undefined ? '' : JSON.stringify(r.before)}
            </td>
            <td className="py-1 align-top whitespace-pre-wrap text-success">
              {r.after === undefined ? '' : JSON.stringify(r.after)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
