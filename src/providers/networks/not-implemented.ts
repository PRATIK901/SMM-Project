import type { Network } from "@/generated/prisma/enums";

import { NotImplementedProviderError } from "../errors";
import type { SocialProvider } from "../types";

/**
 * A placeholder adapter for a real network: every method throws
 * "Not implemented: provide the official API docs". Placeholders are NOT in
 * the registry. Replace one only once that network's official API docs are
 * in the repo (CLAUDE.md rule 2): never guess endpoints, scopes or limits.
 */
export function notImplementedProvider(network: Network): SocialProvider {
  const fail = (method: string) => () => {
    throw new NotImplementedProviderError(network, method);
  };
  return {
    key: network.toLowerCase(),
    capabilities: fail("capabilities"),
    startConnect: fail("startConnect"),
    completeConnect: fail("completeConnect"),
    refreshCredentials: fail("refreshCredentials"),
    listProfiles: fail("listProfiles"),
    publish: fail("publish"),
    uploadMedia: fail("uploadMedia"),
    fetchMessages: fail("fetchMessages"),
    sendReply: fail("sendReply"),
    likeMessage: fail("likeMessage"),
    fetchProfileMetrics: fail("fetchProfileMetrics"),
    fetchPostMetrics: fail("fetchPostMetrics"),
  };
}
