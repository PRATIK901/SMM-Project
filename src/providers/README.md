# Social network provider adapters

All communication with social networks goes through an adapter in this
folder. Nothing else in the codebase may call a network API directly, and
adapters never touch the database: services call them and store results.

| File            | What it is                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`      | The `SocialProvider` interface, `Capabilities`, and data shapes (profiles, messages, metrics) named after the reference doc's fields                                    |
| `networks.ts`   | Facts from the reference doc: network names, the Post Types table (with our message kind), reply post types, publishing networks, which message fields each network has |
| `registry.ts`   | `REAL_PROVIDERS` keyed by network (**empty**), `getProvider(providerKey, network)`, `capabilitiesFor()`                                                                 |
| `errors.ts`     | `UnsupportedCapabilityError`, `NotImplementedProviderError`                                                                                                             |
| `demo/`         | The Demo provider: stable fake data for every network (seeded random)                                                                                                   |
| `networks/*.ts` | One **placeholder** per real network. Every method throws "Not implemented: provide the official API docs". Not registered.                                             |
| `listening/`    | The `ListeningSource` interface and the Demo listening source (see below)                                                                                               |

## Rules

- **Capabilities are honest.** `capabilities(network)` says which methods a
  network supports; the UI hides the rest, and calling one throws
  `UnsupportedCapabilityError`. Nothing is faked.
- **No guessing.** A real adapter is written only once that network's
  official API documentation is in the repo: never invent endpoints, scopes,
  fields or limits (CLAUDE.md rule 2). Then implement the placeholder and add
  it to `REAL_PROVIDERS`.
- **Media rules per network:** `validateMedia(network, media)` is optional.
  A real adapter fills it in from that network's documented limits (types,
  sizes, counts, lengths); the post composer will call it through
  `validateMediaForNetwork()` before scheduling. Files are never transcoded,
  so a file that breaks a rule must be replaced. The Demo provider leaves it
  out instead of inventing limits.
- **Dropping profiles for media:** `mediaProblemForProfile()` (registry)
  decides from `uploadMedia` and `validateMedia` only. The composer lists the
  profiles that would be dropped and asks before saving.
- **Publishing media:** `uploadMedia` gets a `readBytes()` function instead
  of bytes, so adapters that don't need the file (Demo) never download it.
- **Messages** (`ProviderMessage`) use the doc's Message Fields: fill
  `fromProfilePicture` and `visualMedia` (`{ mediaUrl, mediaType }`) only
  where the network provides them. DM media URLs may be null (the doc says
  they don't work); the inbox shows a placeholder.
- **Reply and like** are shown in the inbox only when `capabilities()`
  says so (and, for replies, the doc has a reply type for the post type).
- **Rate limits:** a real adapter may implement `rateLimits(network)`,
  returning token buckets (capacity, refill per second, per provider or per
  profile) taken from that network's official docs. Background jobs take a
  token per call and wait when a bucket is empty. Never invent limits; the
  Demo provider declares none.
- **Errors:** throw `ProviderError` (`src/providers/errors.ts`) with
  `retryable: true` only when the call certainly had no effect (for publish:
  nothing was posted). Jobs then retry with backoff, honouring
  `retryAfterMs`. Any other error fails a publish at once (it may have
  posted) and is retried for reads.
- **Tokens** returned by `completeConnect` / `refreshCredentials` are stored
  encrypted (AES-256-GCM, `src/server/crypto/encryption.ts`). Demo profiles
  have none.

## Demo provider

- Profiles: fictional brands; Google My Business gets an address and store
  code (the doc's `network_metadata`).
- Messages: only post types from the doc's Post Types table for the network
  (own posts, ads, comments, DMs, mentions, reviews, follower alerts, and the
  profile's replies), and only the message fields the doc's Message Fields
  table lists for that network. The same profile and day always produce the
  same messages, so syncing again adds nothing new.
- Metrics: only keys the doc lists for the network
  (`src/lib/metrics/catalog.ts`), and only plain counts. Breakdowns
  (`*_by_*`), rates and scores, and durations or money are left out because
  the doc gives no value format for them.
- Capabilities: publish and upload only on the doc's publishing networks;
  reply where the Post Types table has a reply, comment or DM type; like is
  off everywhere; metrics where the doc has count metrics; no credential
  refresh.

## Listening sources (`listening/`)

Listening topics are filled through `ListeningSource` (`listening/types.ts`):
`collect(request)` gets a topic's keywords, any/all mode, exclusions,
networks, the workspace's connected profiles and a period, and returns
messages with the doc's Listening Message Fields (plus the connected
profile id, an opaque distribution type and a repost flag).
`getListeningSource()` returns the **Demo source** (`listening/demo.ts`),
which fills only the fields the doc lists per network. The listening
service, not the source, applies the topic query and themes and stores the
messages. A real source is added only once its official docs are supplied.
