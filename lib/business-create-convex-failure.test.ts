import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BUSINESS_EDIT_TOKEN_HEADER } from "@/lib/business-edit-token";

const { getCloudflareEnv, auditKvRecords } = vi.hoisted(() => {
  const records = new Map<string, { expiresAt: number; value: string }>();
  const memoryKv = (): KVNamespace => ({
    delete(key) {
      records.delete(key);
      return Promise.resolve();
    },
    get(key) {
      const entry = records.get(key);
      if (!entry || Date.now() > entry.expiresAt) {
        records.delete(key);
        return Promise.resolve(null);
      }
      return Promise.resolve(entry.value);
    },
    list() {
      return Promise.resolve({ keys: [], list_complete: true });
    },
    put(key, value, opts) {
      records.set(key, {
        expiresAt: Date.now() + (opts?.expirationTtl ?? 60) * 1000,
        value,
      });
      return Promise.resolve();
    },
  });
  return {
    auditKvRecords: records,
    getCloudflareEnv: (): Promise<CloudflareEnv> =>
      Promise.resolve({ AUDIT_KV: memoryKv() }),
  };
});

vi.mock(import("@/lib/cloudflare-env"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getCloudflareEnv,
  };
});

vi.mock(import("@/lib/audit-env"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getCloudflareEnv,
  };
});

const businessId = "audit-repeat-create";
const editTokenKey = `business-edit-token:${businessId}`;
const existingTokenHash = "existing-edit-token-hash";

const postCreate = (): Request =>
  new Request("https://listwell.dev/api/businesses", {
    body: JSON.stringify({
      category: "food",
      id: businessId,
      locations: [{ address: "West End, Brisbane", name: "Blackstar Coffee" }],
      name: "Blackstar Coffee",
    }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });

describe("POST /api/businesses when Convex create fails", () => {
  beforeEach(() => {
    auditKvRecords.clear();
    auditKvRecords.set(editTokenKey, {
      expiresAt: Date.now() + 60_000,
      value: existingTokenHash,
    });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("Failed to fetch")
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 500 and keeps the existing edit token", async () => {
    const { POST } = await import("@/app/api/businesses/route");
    const response = await POST(postCreate());
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toStrictEqual({
      error: "Could not save this audit",
    });
    expect({
      businessStored: auditKvRecords.has(`business:${businessId}`),
      editToken: response.headers.get(BUSINESS_EDIT_TOKEN_HEADER),
      tokenHash: auditKvRecords.get(editTokenKey)?.value,
    }).toStrictEqual({
      businessStored: false,
      editToken: null,
      tokenHash: existingTokenHash,
    });
    expect(console.error).toHaveBeenCalledWith(
      "businesses.create Convex call failed",
      "Failed to fetch"
    );
  });
});
