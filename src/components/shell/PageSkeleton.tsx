// Shared placeholder shown by each route's loading.tsx while its Server
// Component data fetch is in flight, so navigation feels responsive
// instead of frozen on a slow connection.
export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid animate-pulse gap-5">
      <div className="-mx-4 -mt-5 h-28 bg-primary md:mx-0 md:mt-0 md:rounded-3xl" />
      {Array.from({ length: rows + 2 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="h-11 w-11 shrink-0 rounded-xl bg-muted" />
          <div className="grid flex-1 gap-2">
            <div className="h-3.5 w-3/5 rounded-full bg-muted" />
            <div className="h-3 w-2/5 rounded-full bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
