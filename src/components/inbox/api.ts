"use client";

/** GET a JSON inbox endpoint; throws with the server's message on error. */
export async function fetchInboxJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body
        ? (body as { error?: { message?: string } }).error?.message
        : undefined;
    throw new Error(message ?? `Request failed (${response.status}).`);
  }
  return body as T;
}

/** Query keys; invalidate ["inbox"] to refresh everything. */
export const inboxKeys = {
  all: ["inbox"] as const,
  list: (params: string) => ["inbox", "list", params] as const,
  message: (id: string) => ["inbox", "message", id] as const,
  cases: ["inbox", "cases"] as const,
};
