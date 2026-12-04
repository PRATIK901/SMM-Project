/** Loading placeholder for settings pages. */
export function SettingsFallback() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
      <div className="h-40 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
