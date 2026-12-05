/** Loading placeholder for publishing pages. */
export function PublishingFallback() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className="h-10 w-64 animate-pulse rounded-lg bg-muted" />
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
