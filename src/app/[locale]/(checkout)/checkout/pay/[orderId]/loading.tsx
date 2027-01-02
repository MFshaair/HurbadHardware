import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8">
      <Skeleton className="h-8 w-48" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
