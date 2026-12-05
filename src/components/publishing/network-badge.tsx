import type { Network } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { NETWORK_LABELS } from "@/providers/networks";

/**
 * A neutral network marker (short text, no network logos or colours), named
 * for screen readers by the network's full name.
 */
const SHORT: Record<Network, string> = {
  TWITTER: "X",
  FACEBOOK: "FB",
  INSTAGRAM: "IG",
  LINKEDIN: "in",
  YOUTUBE: "YT",
  PINTEREST: "Pin",
  TIKTOK: "TT",
  GOOGLE_MY_BUSINESS: "GMB",
  WHATSAPP: "WA",
  APPLE_APPSTORE: "iOS",
  GOOGLE_PLAYSTORE: "Play",
  THREADS: "Th",
  BLUESKY: "Bs",
};

export function NetworkBadge({
  network,
  className,
}: {
  network: Network;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={NETWORK_LABELS[network]}
      title={NETWORK_LABELS[network]}
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded border bg-background px-1 text-[10px] leading-none font-semibold text-foreground",
        className,
      )}
    >
      {SHORT[network]}
    </span>
  );
}
