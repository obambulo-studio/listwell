import { describe, expect, it, vi } from "vitest";

import {
  auditKvRateLimitFailClosed,
  consumeRateLimit,
  evaluateRateLimit,
  rateLimitHttpError,
  TOO_MANY_REQUESTS_ERROR,
} from "./rate-limit-kv";
import { runInSeries } from "./run-in-series";

const memoryKv = (): KVNamespace => {
  const store = new Map<string, { value: string; expiresAt: number }>();
  return {
    delete(key) {
      store.delete(key);
      return Promise.resolve();
    },
    get(key) {
      const entry = store.get(key);
      if (!entry) {
        return Promise.resolve(null);
      }
      if (Date.now() > entry.expiresAt) {
        store.delete(key);
        return Promise.resolve(null);
      }
      return Promise.resolve(entry.value);
    },
    list() {
      return Promise.resolve({ keys: [], list_complete: true });
    },
    put(key, value, opts) {
      store.set(key, {
        expiresAt: Date.now() + (opts?.expirationTtl ?? 60) * 1000,
        value,
      });
      return Promise.resolve();
    },
  };
};

const failingKv = (): KVNamespace => ({
  delete() {
    return Promise.resolve();
  },
  get() {
    return Promise.reject(new Error("kv get failed"));
  },
  list() {
    return Promise.resolve({ keys: [], list_complete: true });
  },
  put() {
    return Promise.reject(new Error("kv put failed"));
  },
});

const request = new Request("https://listwell.dev/api/discover");

describe(auditKvRateLimitFailClosed, () => {
  it("closes business routes outside local development", () => {
    try {
      vi.stubEnv("NODE_ENV", "production");
      expect(auditKvRateLimitFailClosed()).toBeTruthy();
      vi.stubEnv("NODE_ENV", "development");
      expect(auditKvRateLimitFailClosed()).toBeFalsy();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects a missing binding when business routes fail closed", async () => {
    try {
      vi.stubEnv("NODE_ENV", "production");
      await expect(
        evaluateRateLimit({
          bucket: "businesses-post",
          env: null,
          failClosed: auditKvRateLimitFailClosed(),
          request,
        })
      ).resolves.toStrictEqual({ allowed: false, reason: "unavailable" });
      vi.stubEnv("NODE_ENV", "development");
      await expect(
        evaluateRateLimit({
          bucket: "businesses-post",
          env: null,
          failClosed: auditKvRateLimitFailClosed(),
          request,
        })
      ).resolves.toStrictEqual({ allowed: true });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe(consumeRateLimit, () => {
  it("allows up to maxRequests then blocks", async () => {
    const env: CloudflareEnv = { AUDIT_KV: memoryKv() };
    await runInSeries([0, 1, 2], async () => {
      await expect(
        consumeRateLimit({ bucket: "test", env, maxRequests: 3, request })
      ).resolves.toBeTruthy();
    });
    await expect(
      consumeRateLimit({ bucket: "test", env, maxRequests: 3, request })
    ).resolves.toBeFalsy();
  });

  it("fails open without KV by default, closed when requested", async () => {
    await expect(
      consumeRateLimit({ bucket: "test", env: null, request })
    ).resolves.toBeTruthy();
    await expect(
      consumeRateLimit({
        bucket: "test",
        env: null,
        failClosed: true,
        request,
      })
    ).resolves.toBeFalsy();
  });

  it("fails open when KV throws by default, closed when requested", async () => {
    const env: CloudflareEnv = { AUDIT_KV: failingKv() };
    await expect(
      consumeRateLimit({ bucket: "test", env, request })
    ).resolves.toBeTruthy();
    await expect(
      evaluateRateLimit({
        bucket: "test",
        env,
        failClosed: true,
        request,
      })
    ).resolves.toStrictEqual({ allowed: false, reason: "unavailable" });
  });
});

describe(evaluateRateLimit, () => {
  it("reports a missing binding as unavailable only when fail closed", async () => {
    await expect(
      evaluateRateLimit({ bucket: "test", env: null, request })
    ).resolves.toStrictEqual({ allowed: true });
    await expect(
      evaluateRateLimit({
        bucket: "test",
        env: null,
        failClosed: true,
        request,
      })
    ).resolves.toStrictEqual({ allowed: false, reason: "unavailable" });
  });

  it("keeps the KV TTL at 60 seconds through the window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T00:00:00.000Z"));
    try {
      const kv = memoryKv();
      const put = vi.spyOn(kv, "put");
      const env: CloudflareEnv = { AUDIT_KV: kv };
      await evaluateRateLimit({
        bucket: "test",
        env,
        maxRequests: 5,
        request,
      });
      vi.setSystemTime(new Date("2026-12-14T00:00:30.000Z"));
      await evaluateRateLimit({
        bucket: "test",
        env,
        maxRequests: 5,
        request,
      });
      expect(put).toHaveBeenCalledTimes(2);
      for (const call of put.mock.calls) {
        expect(call[2]?.expirationTtl).toBe(60);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports the limit separately from an outage", async () => {
    const env: CloudflareEnv = { AUDIT_KV: memoryKv() };
    await expect(
      evaluateRateLimit({ bucket: "test", env, maxRequests: 1, request })
    ).resolves.toStrictEqual({ allowed: true });
    await expect(
      evaluateRateLimit({ bucket: "test", env, maxRequests: 1, request })
    ).resolves.toStrictEqual({ allowed: false, reason: "limited" });
  });
});

describe(rateLimitHttpError, () => {
  it("uses 503 for an outage and 429 for the limit", () => {
    expect(
      rateLimitHttpError(
        { allowed: false, reason: "unavailable" },
        "Checkout is not available right now."
      )
    ).toStrictEqual({
      error: "Checkout is not available right now.",
      status: 503,
    });
    expect(
      rateLimitHttpError(
        { allowed: false, reason: "limited" },
        "Checkout is not available right now."
      )
    ).toStrictEqual({ error: TOO_MANY_REQUESTS_ERROR, status: 429 });
    expect(
      rateLimitHttpError(
        { allowed: true },
        "Checkout is not available right now."
      )
    ).toBeNull();
  });
});
