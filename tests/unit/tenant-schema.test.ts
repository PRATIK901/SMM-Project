/**
 * Tenant isolation, enforced by the schema itself (CLAUDE.md rule 5).
 *
 * Reads prisma/schema.prisma and the migrations, and proves that:
 * - every tenant table carries a required workspaceId;
 * - every link between tenant tables is a composite (workspaceId, id) foreign
 *   key, so Postgres refuses a row pointing at another workspace's data;
 * - every table has Row Level Security on (closed to the Data API).
 *
 * tests/db/tenant-isolation.db.test.ts proves the same against the live DB.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = process.cwd();
const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");

/**
 * Tables that are not owned by a workspace. Workspace is the tenant itself;
 * RateLimitBucket holds providers' rate-limit counters (no tenant data).
 */
const GLOBAL_MODELS = new Set([
  "User",
  "Plan",
  "PlanPrice",
  "Workspace",
  "RateLimitBucket",
]);

/** Tenant tables whose workspaceId may be NULL (see docs/DATA-MODEL.md). */
const OPTIONAL_WORKSPACE_MODELS = new Set(["AuditLog"]);

interface Model {
  name: string;
  body: string;
}

const models: Model[] = [
  ...schema.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm),
].map((m) => ({ name: m[1], body: m[2] }));
const modelNames = new Set(models.map((m) => m.name));
const tenantModels = models.filter((m) => !GLOBAL_MODELS.has(m.name));

describe("tenant isolation in the schema", () => {
  it("only AuditLog may have a NULL workspaceId", () => {
    const nullable = tenantModels
      .filter((m) => /^\s+workspaceId\s+String\?/m.test(m.body))
      .map((m) => m.name);
    expect(nullable).toEqual([...OPTIONAL_WORKSPACE_MODELS]);
  });

  it("finds the models", () => {
    expect(models.length).toBe(42);
    expect(tenantModels.length).toBe(37);
  });

  it.each(tenantModels.map((m) => [m.name, m] as const))(
    "%s has a required workspaceId linked to Workspace",
    (_name, model) => {
      // Required (no "?"); one-per-workspace tables add @unique. The only
      // exception is AuditLog: account-level events have no workspace.
      const optional = OPTIONAL_WORKSPACE_MODELS.has(model.name) ? "\\??" : "";
      expect(model.body).toMatch(
        new RegExp(
          `^\\s+workspaceId\\s+String${optional}\\s+(@unique\\s+)?@db\\.Uuid`,
          "m",
        ),
      );
      expect(model.body).toMatch(
        new RegExp(
          `^\\s+workspace\\s+Workspace${optional}\\s+@relation\\(fields: \\[workspaceId\\], references: \\[id\\]`,
          "m",
        ),
      );
    },
  );

  // Every relation from a tenant model to another tenant model.
  const tenantLinks = tenantModels.flatMap((model) =>
    [...model.body.matchAll(/^\s+(\w+)\s+(\w+)\??\s+@relation\((.*)\)/gm)]
      .filter(
        ([, , target]) => modelNames.has(target) && !GLOBAL_MODELS.has(target),
      )
      .map(([, field, target, args]) => ({
        model: model.name,
        field,
        target,
        args,
      })),
  );

  it("finds the tenant-to-tenant links", () => {
    expect(tenantLinks.length).toBeGreaterThan(30);
  });

  it.each(
    tenantLinks.map(
      (l) => [`${l.model}.${l.field} -> ${l.target}`, l] as const,
    ),
  )(
    "%s is a composite (workspaceId, ...) foreign key onto a unique key",
    (_label, link) => {
      expect(link.args).toMatch(/fields: \[workspaceId, \w+\]/);
      const refs = /references: \[(workspaceId, \w+)\]/.exec(link.args);
      expect(refs, "references must start with workspaceId").not.toBeNull();
      // Postgres needs a matching unique key on the target table.
      const target = models.find((m) => m.name === link.target);
      expect(target?.body).toContain(`@@unique([${refs?.[1]}])`);
    },
  );
});

describe("row level security in migrations", () => {
  const migrationsDir = path.join(root, "prisma/migrations");
  const sql = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) =>
      readFileSync(path.join(migrationsDir, d.name, "migration.sql"), "utf8"),
    )
    .join("\n");

  const tables = [...sql.matchAll(/CREATE TABLE "(\w+)"/g)].map((m) => m[1]);

  it("creates one table per model", () => {
    expect(tables.length).toBe(models.length);
  });

  it.each(tables)("%s has RLS enabled", (table) => {
    expect(sql).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
  });
});
