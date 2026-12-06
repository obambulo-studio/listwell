import { ConvexHttpClient } from "convex/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getAuditEngineEnv,
  hasAuditKv,
  lookupProvidersFromEnv,
  probeConvexBusinesses,
} = vi.hoisted(() => ({
  getAuditEngineEnv: vi.fn<() => Promise<Record<string, never>>>(),
  hasAuditKv: vi.fn<() => Promise<boolean>>(),
  lookupProvidersFromEnv:
    vi.fn<() => { apple: boolean; google: boolean; osm: true }>(),
  probeConvexBusinesses: vi.fn<() => Promise<"ok" | "error">>(),
}));

vi.mock(import("@/lib/data"), () => ({
  hasAuditKv,
  probeConvexBusinesses,
}));

vi.mock(import("@/lib/audit-env"), () => ({
  getAuditEngineEnv,
  lookupProvidersFromEnv,
}));

const querySpy = vi.spyOn(ConvexHttpClient.prototype, "query");

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    probeConvexBusinesses.mockResolvedValue("ok");
    querySpy.mockResolvedValue({ ok: true });
    hasAuditKv.mockResolvedValue(true);
    getAuditEngineEnv.mockResolvedValue({});
    lookupProvidersFromEnv.mockReturnValue({
      apple: false,
      google: false,
      osm: true,
    });
  });

  it("returns ok when audit KV and OSM lookups are available", async () => {
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=30, stale-while-revalidate=60"
    );
    const body: unknown = await response.json();
    expect(body).toStrictEqual({
      convex: "ok",
      internalSecret: "ok",
      lookups: {
        apple: false,
        google: false,
        osm: true,
      },
      ok: true,
      storage: {
        auditKv: true,
        d1: false,
      },
    });
  });

  it("returns 503 when Convex rejects the internal secret", async () => {
    const leaked = "canary-secret-do-not-log";
    querySpy.mockRejectedValue(
      new Error(`[Request ID: abc] Server Error ${leaked}`)
    );
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body: unknown = await response.json();
    expect(body).toMatchObject({
      convex: "ok",
      internalSecret: "rejected",
      ok: true,
    });
    expect(JSON.stringify(body)).not.toContain(leaked);
  });

  it("sets ok false when audit KV is missing", async () => {
    hasAuditKv.mockResolvedValue(false);
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toMatchObject({
      internalSecret: "ok",
      ok: false,
      storage: { auditKv: false, d1: false },
    });
  });

  it("reflects convex probe errors", async () => {
    probeConvexBusinesses.mockResolvedValue("error");
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toMatchObject({ convex: "error", internalSecret: "ok" });
  });
});
