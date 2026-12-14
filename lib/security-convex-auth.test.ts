import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import * as businesses from "../convex/businesses";
import * as entitlements from "../convex/entitlements";
import * as scans from "../convex/scans";

const repoRoot = path.join(import.meta.dirname, "..");

interface RegisteredFunction {
  exportArgs: () => string;
  handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;
}

const readRegisteredFunction = (value: unknown): RegisteredFunction => {
  if (
    (typeof value !== "object" && typeof value !== "function") ||
    value === null
  ) {
    throw new Error("Expected a Convex function");
  }
  if (!("exportArgs" in value) || typeof value.exportArgs !== "function") {
    throw new Error("Expected Convex args");
  }
  if (!("_handler" in value) || typeof value._handler !== "function") {
    throw new Error("Expected a Convex handler");
  }
  const { exportArgs } = value;
  const handler = value._handler;
  return {
    exportArgs: () => {
      const exported: unknown = Reflect.apply(exportArgs, value, []);
      if (typeof exported !== "string") {
        throw new TypeError("Expected Convex args JSON");
      }
      return exported;
    },
    handler: (ctx, args) => {
      const result: unknown = Reflect.apply(handler, value, [ctx, args]);
      if (!(result instanceof Promise)) {
        throw new Error("Expected an async Convex handler");
      }
      return result;
    },
  };
};

const unreadDatabase = (): unknown =>
  new Proxy(
    {},
    {
      get() {
        throw new Error("database was read");
      },
    }
  );

const rejectWithoutSecret = (
  value: unknown,
  args: Record<string, unknown>
): Promise<unknown> => {
  const registered = readRegisteredFunction(value);
  expect(registered.exportArgs()).toContain("secret");
  return registered.handler(unreadDatabase(), args);
};

describe("internal secret on public Convex functions", () => {
  it("rejects an unauthenticated listDueMonthly call", async () => {
    await expect(
      rejectWithoutSecret(entitlements.listDueMonthly, {
        limit: 1,
        nowIso: "2026-11-30T00:00:00.000Z",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated businesses.create call", async () => {
    await expect(
      rejectWithoutSecret(businesses.create, {
        category: "food",
        name: "Sample Cafe",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated getByExternalId call", async () => {
    await expect(
      rejectWithoutSecret(businesses.getByExternalId, {
        externalId: "health-probe",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated listByExternalIds call", async () => {
    await expect(
      rejectWithoutSecret(businesses.listByExternalIds, {
        externalIds: ["health-probe"],
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated getOwnerId call", async () => {
    await expect(
      rejectWithoutSecret(businesses.getOwnerId, {
        externalId: "health-probe",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated update call", async () => {
    await expect(
      rejectWithoutSecret(businesses.update, {
        externalId: "health-probe",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated setSearchPhrases call", async () => {
    await expect(
      rejectWithoutSecret(businesses.setSearchPhrases, {
        externalId: "health-probe",
        searchPhrases: [],
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated setCompetitors call", async () => {
    await expect(
      rejectWithoutSecret(businesses.setCompetitors, {
        competitors: [],
        externalId: "health-probe",
        hiddenCompetitorPlaceIds: [],
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated claimInternal call", async () => {
    await expect(
      rejectWithoutSecret(businesses.claimInternal, {
        externalIds: ["health-probe"],
        userId: "user-1",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated attachOwnerIfUnowned call", async () => {
    await expect(
      rejectWithoutSecret(businesses.attachOwnerIfUnowned, {
        externalId: "health-probe",
        userId: "user-1",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("does not export a public hasActive query", () => {
    expect(Object.hasOwn(entitlements, "hasActive")).toBeFalsy();
  });

  it("rejects an unauthenticated getLatestComplete call", async () => {
    await expect(
      rejectWithoutSecret(scans.getLatestComplete, {
        businessExternalId: "health-probe",
      })
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects an unauthenticated getOnceRescanStatus call", async () => {
    await expect(
      rejectWithoutSecret(entitlements.getOnceRescanStatus, {
        businessExternalId: "health-probe",
        nowIso: "2026-11-30T00:00:00.000Z",
      })
    ).rejects.toThrow("Unauthorized");
  });
});

describe("Better Auth rate limit storage", () => {
  it("stores limits in the database without changing the code email", () => {
    const source = readFileSync(path.join(repoRoot, "convex/auth.ts"), "utf-8");
    expect(source).toContain("rateLimit: {");
    expect(source).toContain("enabled: true");
    expect(source).toContain('storage: "database"');
    expect(source).toContain("emailOTP({");
    expect(source).toContain("async sendVerificationOTP");
  });
});
