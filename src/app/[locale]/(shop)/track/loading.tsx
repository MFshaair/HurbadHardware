import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-10">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="mt-8 h-12 w-full" />
      <Skeleton className="h-10 w-32" />
    </div>
  );
}
