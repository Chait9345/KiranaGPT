// Shared placeholder shown by each route's loading.tsx while its Server
// Component data fetch is in flight, so navigation feels responsive
// instead of frozen on a slow connection.
export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid animate-pulse gap-4">
      <div className="h-24 rounded-2xl border border-border bg-card" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl border border-border bg-card" />
        ))}
      </div>
      <div className="h-64 rounded-2xl border border-border bg-card" />
    </div>
  );
}
