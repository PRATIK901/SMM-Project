/** The networks with a report page, and their URL slugs. Client-safe. */
import type { Network } from "@/generated/prisma/enums";

export const REPORT_NETWORKS = [
  { slug: "x", network: "TWITTER" },
  { slug: "facebook", network: "FACEBOOK" },
  { slug: "instagram", network: "INSTAGRAM" },
  { slug: "linkedin", network: "LINKEDIN" },
  { slug: "youtube", network: "YOUTUBE" },
  { slug: "pinterest", network: "PINTEREST" },
  { slug: "threads", network: "THREADS" },
  { slug: "tiktok", network: "TIKTOK" },
  { slug: "bluesky", network: "BLUESKY" },
] as const satisfies readonly { slug: string; network: Network }[];

export type ReportNetworkSlug = (typeof REPORT_NETWORKS)[number]["slug"];

export function networkForSlug(slug: string): Network | null {
  return REPORT_NETWORKS.find((n) => n.slug === slug)?.network ?? null;
}
