// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const publishDueDeliveries = vi.fn(async () => ({
  due: 1,
  published: 1,
  failed: 0,
  skipped: 0,
}));
vi.mock("@/server/services/publishing/due", () => ({ publishDueDeliveries }));

const SECRET = "s".repeat(40);

async function call(authorization?: string) {
  vi.resetModules();
  const { GET } = await import("@/app/api/cron/publish-due/route");
  return GET(
    new Request("http://localhost/api/cron/publish-due", {
      headers: authorization ? { authorization } : {},
    }),
  );
}

describe("/api/cron/publish-due", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "postgresql://x");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "media-test");
    publishDueDeliveries.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses everyone when CRON_SECRET isn't set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(401);
    expect(publishDueDeliveries).not.toHaveBeenCalled();
  });

  it("refuses a missing or wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    expect((await call()).status).toBe(401);
    expect((await call(`Bearer ${"x".repeat(40)}`)).status).toBe(401);
    expect((await call(SECRET)).status).toBe(401);
    expect(publishDueDeliveries).not.toHaveBeenCalled();
  });

  it("sends due deliveries with the right secret", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      due: 1,
      published: 1,
      failed: 0,
      skipped: 0,
    });
  });
});
