import "server-only";

import { getProvider } from "@/providers/registry";
import type { ProfileContext, SocialProvider } from "@/providers/types";
import { decryptSecret } from "@/server/crypto/encryption";
import type { ProfileForProvider } from "@/server/repositories/social-profiles";

/** AAD for a stored token: binds it to its profile and slot. */
export function tokenContext(profileId: string, slot: "access" | "refresh") {
  return `social_profile:${profileId}:${slot}`;
}

/** The adapter for a stored profile plus the context its methods take. */
export function providerFor(profile: ProfileForProvider): {
  provider: SocialProvider;
  context: ProfileContext;
} {
  const provider = getProvider(profile.providerKey, profile.networkType);
  const credentials = profile.accessTokenEncrypted
    ? {
        accessToken: decryptSecret(
          profile.accessTokenEncrypted,
          tokenContext(profile.id, "access"),
        ),
        refreshToken: profile.refreshTokenEncrypted
          ? decryptSecret(
              profile.refreshTokenEncrypted,
              tokenContext(profile.id, "refresh"),
            )
          : null,
        expiresAt: profile.tokenExpiresAt,
      }
    : null;
  return {
    provider,
    context: {
      network: profile.networkType,
      nativeId: profile.nativeId,
      name: profile.name,
      nativeName: profile.nativeName,
      credentials,
    },
  };
}
