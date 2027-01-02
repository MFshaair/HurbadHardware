import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="mx-auto max-w-md space-y-8 px-4 py-16 text-center">
      <div className="space-y-3">
        <Skeleton className="mx-auto h-7 w-40" />
        <Skeleton className="mx-auto h-4 w-full" />
      </div>
      <div className="space-y-3 border-t border-hairline pt-8 dark:border-hairline-dark">
        <Skeleton className="mx-auto h-7 w-40" />
        <Skeleton className="mx-auto h-4 w-full" />
      </div>
      <Skeleton className="mx-auto h-10 w-32" />
    </div>
  );
}
