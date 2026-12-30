import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-10">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-4 w-full" />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
