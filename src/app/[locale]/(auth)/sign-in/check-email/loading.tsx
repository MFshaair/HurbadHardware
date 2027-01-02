import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="max-w-md space-y-4">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-12 w-48" />
    </div>
  );
}
