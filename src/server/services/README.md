# Services (server-only)

Business logic used by Server Actions and Route Handlers. Services call
repositories for data access and providers for network access; they never use
Prisma directly. Every file starts with `import "server-only";`.
