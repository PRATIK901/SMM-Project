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
