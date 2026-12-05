/**
 * Which adapter handles which network.
 *
 * REAL_PROVIDERS is keyed by network and is empty on purpose: no real
 * network adapter exists until that network's official API docs are
 * provided (the placeholders in ./networks are NOT registered). Every
 * network can use the Demo provider.
 */
import type { Network } from "@/generated/prisma/enums";

import { DEMO_PROVIDER_KEY, demoProvider } from "./demo/demo-provider";
import type {
  Capabilities,
  MediaForValidation,
  MediaValidationIssue,
  SocialProvider,
} from "./types";

export const REAL_PROVIDERS: Partial<Record<Network, SocialProvider>> = {};

/** The real adapter for a network, if one exists. */
export function getRealProvider(network: Network): SocialProvider | null {
  return REAL_PROVIDERS[network] ?? null;
}

/** The adapter a stored profile uses (SocialProfile.providerKey). */
export function getProvider(
  providerKey: string,
  network: Network,
): SocialProvider {
  if (providerKey === DEMO_PROVIDER_KEY) return demoProvider;
  const real = getRealProvider(network);
  if (real && real.key === providerKey) return real;
  throw new Error(`No provider "${providerKey}" for ${network}.`);
}

export function capabilitiesFor(
  providerKey: string,
  network: Network,
): Capabilities {
  return getProvider(providerKey, network).capabilities(network);
}

/**
 * The network's media problems for a post, from its provider's
 * `validateMedia` hook. No hook (the Demo provider, for now) means no checks:
 * per-network limits are never invented.
 */
export function validateMediaForNetwork(
  providerKey: string,
  network: Network,
  media: MediaForValidation[],
): MediaValidationIssue[] {
  const provider = getProvider(providerKey, network);
  return provider.validateMedia?.(network, media) ?? [];
}

/**
 * Why a profile can't take a post's media, or null if it can. Used to warn
 * before profiles are dropped (the doc: "If a request includes multiple
 * profiles and the attached media is not supported for one of those
 * profiles, the unsupported profile will be dropped"). Rules come only from
 * the provider: its `uploadMedia` capability and `validateMedia` hook. The
 * Demo provider accepts any media on its publishing networks.
 */
export function mediaProblemForProfile(
  providerKey: string,
  network: Network,
  media: MediaForValidation[],
): string | null {
  if (media.length === 0) return null;
  if (!capabilitiesFor(providerKey, network).uploadMedia) {
    return "can't post media";
  }
  const issues = validateMediaForNetwork(providerKey, network, media);
  return issues.length > 0 ? issues.map((i) => i.message).join(" ") : null;
}

export { DEMO_PROVIDER_KEY, demoProvider };
