/**
 * Turns an audit entry's metadata into one readable line, e.g.
 * `name: Old → New · timezone: UTC → Asia/Kolkata` or `email: a@b.com · role: ADMIN`.
 */
export function formatAuditDetails(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return "";
  }
  return Object.entries(metadata as Record<string, unknown>)
    .map(([key, value]) => `${key}: ${formatValue(value)}`)
    .join(" · ");
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if ("from" in v && "to" in v) {
      return `${formatValue(v.from)} → ${formatValue(v.to)}`;
    }
    return JSON.stringify(value);
  }
  return String(value);
}

/** Page cursor for the audit log: "<ISO time>_<id>" of the last row shown. */
export function encodeAuditCursor(row: { createdAt: Date; id: string }) {
  return `${row.createdAt.toISOString()}_${row.id}`;
}

export function decodeAuditCursor(
  cursor: string | undefined,
): { createdAt: Date; id: string } | undefined {
  if (!cursor) return undefined;
  const [time, id] = cursor.split("_");
  const createdAt = new Date(time ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) return undefined;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  return { createdAt, id };
}
