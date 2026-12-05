/**
 * Supabase resumable (TUS) upload endpoint. Supabase's docs say to use the
 * direct storage hostname, `https://<project-ref>.storage.supabase.co`, for
 * hosted projects; other URLs (custom domains, local Supabase) use the
 * project URL itself.
 */
export function resumableUploadEndpoint(supabaseUrl: string): string {
  const url = new URL(supabaseUrl);
  const hosted = /^([a-z0-9]+)\.supabase\.co$/i.exec(url.hostname);
  if (hosted) {
    return `https://${hosted[1]}.storage.supabase.co/storage/v1/upload/resumable`;
  }
  return `${url.origin}/storage/v1/upload/resumable`;
}
