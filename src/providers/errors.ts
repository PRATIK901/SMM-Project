import type { Network } from "@/generated/prisma/enums";

import type { Capability } from "./types";

/** A method was called that this network does not support. */
export class UnsupportedCapabilityError extends Error {
  readonly capability: Capability;
  readonly network: Network;

  constructor(network: Network, capability: Capability) {
    super(`${capability} is not supported for ${network}.`);
    this.name = "UnsupportedCapabilityError";
    this.capability = capability;
    this.network = network;
  }
}

/** Thrown by the placeholder adapters for real networks. */
export class NotImplementedProviderError extends Error {
  constructor(network: Network, method: string) {
    super(
      `Not implemented: provide the official API docs (${network}.${method}).`,
    );
    this.name = "NotImplementedProviderError";
  }
}

/**
 * A network call failed. Adapters throw this to say whether trying again
 * is safe and useful:
 * - retryable: the network was busy, rate-limited or unreachable and the
 *   request certainly had no effect (for publish: nothing was posted).
 *   Background jobs try again later, with backoff.
 * - otherwise the job fails at once (bad token, rejected content…).
 * Any other error thrown by an adapter counts as not retryable for publish
 * (it may have been posted) and retryable for reads (syncs).
 */
export class ProviderError extends Error {
  readonly retryable: boolean;
  /** The network's own "retry after", when it gives one. */
  readonly retryAfterMs: number | null;

  constructor(
    message: string,
    options: {
      retryable: boolean;
      retryAfterMs?: number | null;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "ProviderError";
    this.retryable = options.retryable;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}
