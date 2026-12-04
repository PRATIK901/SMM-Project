/** Placeholder shown while a form's request data (session, URL) loads. */
export function FormFallback() {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col gap-4">
      <span className="sr-only">Loading…</span>
      <div className="h-8 animate-pulse rounded-lg bg-muted" />
      <div className="h-8 animate-pulse rounded-lg bg-muted" />
      <div className="h-8 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
