# Social network provider adapters

All communication with social networks goes through an adapter in this folder.
Nothing else in the codebase may call a network API directly.

Status: **empty**. The adapter interface and the **Demo** provider (fake data,
no network calls) are added in a later part. A real network adapter is added
only after that network's official API documentation has been provided — never
invent endpoints, scopes, fields or limits (see CLAUDE.md, rule 2).
