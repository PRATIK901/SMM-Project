/**
 * The queue's round-robin rule: the next member after the one who got the
 * last case, in a stable order (user id), wrapping around. A member who
 * left the queue's teams is simply skipped. Safe for client and server.
 */
export function nextRoundRobin(
  candidates: string[],
  lastAssigned: string | null,
): string | null {
  const ordered = [...new Set(candidates)].sort();
  if (ordered.length === 0) return null;
  if (!lastAssigned) return ordered[0]!;
  return ordered.find((id) => id > lastAssigned) ?? ordered[0]!;
}
