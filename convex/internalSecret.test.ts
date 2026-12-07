/// <reference types="vite/client" />

import { convexTest } from "convex-test";
import type { TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.*s", "!./**/*.test.ts"]);

const RIGHT_SECRET = "listwell-test-internal-secret";
const WRONG_SECRET = "wrong-internal-secret";

type Convex = TestConvex<typeof schema>;

const fresh = (): Convex => convexTest(schema, modules);

const createBusiness = (t: Convex, externalId: string) =>
  t.mutation(api.businesses.create, {
    category: "food",
    externalId,
    name: "Blackstar Coffee",
    secret: RIGHT_SECRET,
  });

describe("internal secret gates", () => {
  beforeEach(() => {
    vi.stubEnv("INTERNAL_API_SECRET", RIGHT_SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gates businesses.getByExternalId", async () => {
    const missing = fresh();
    await expect(
      missing.query(api.businesses.getByExternalId, {
        externalId: "missing",
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.query(api.businesses.getByExternalId, {
        externalId: "missing",
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-read");
    const row = await allowed.query(api.businesses.getByExternalId, {
      externalId: "biz-read",
      secret: RIGHT_SECRET,
    });
    expect(row?.name).toBe("Blackstar Coffee");
  });

  it("gates businesses.listByExternalIds", async () => {
    const missing = fresh();
    await expect(
      missing.query(api.businesses.listByExternalIds, {
        externalIds: ["missing"],
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.query(api.businesses.listByExternalIds, {
        externalIds: ["missing"],
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-list");
    const rows = await allowed.query(api.businesses.listByExternalIds, {
      externalIds: ["biz-list"],
      secret: RIGHT_SECRET,
    });
    expect(rows.map((row) => row.name)).toStrictEqual(["Blackstar Coffee"]);
  });

  it("gates businesses.getOwnerId", async () => {
    const missing = fresh();
    await expect(
      missing.query(api.businesses.getOwnerId, {
        externalId: "missing",
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.query(api.businesses.getOwnerId, {
        externalId: "missing",
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-owner");
    await expect(
      allowed.query(api.businesses.getOwnerId, {
        externalId: "biz-owner",
        secret: RIGHT_SECRET,
      })
    ).resolves.toBeNull();
    await allowed.mutation(api.businesses.claimInternal, {
      externalIds: ["biz-owner"],
      secret: RIGHT_SECRET,
      userId: "user-1",
    });
    await expect(
      allowed.query(api.businesses.getOwnerId, {
        externalId: "biz-owner",
        secret: RIGHT_SECRET,
      })
    ).resolves.toBe("user-1");
  });

  it("gates businesses.create", async () => {
    const missing = fresh();
    await expect(
      missing.mutation(api.businesses.create, {
        category: "food",
        name: "Blackstar Coffee",
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.mutation(api.businesses.create, {
        category: "food",
        name: "Blackstar Coffee",
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    const created = await createBusiness(allowed, "biz-create");
    expect(created.created).toBeTruthy();
    expect(created.business.name).toBe("Blackstar Coffee");
  });

  it("gates businesses.update", async () => {
    const missing = fresh();
    await expect(
      missing.mutation(api.businesses.update, {
        externalId: "missing",
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.mutation(api.businesses.update, {
        externalId: "missing",
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-update");
    const updated = await allowed.mutation(api.businesses.update, {
      externalId: "biz-update",
      name: "Blackstar Roasters",
      secret: RIGHT_SECRET,
    });
    expect(updated.name).toBe("Blackstar Roasters");
  });

  it("gates businesses.setSearchPhrases", async () => {
    const missing = fresh();
    await expect(
      missing.mutation(api.businesses.setSearchPhrases, {
        externalId: "missing",
        searchPhrases: [],
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.mutation(api.businesses.setSearchPhrases, {
        externalId: "missing",
        searchPhrases: [],
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-phrases");
    const updated = await allowed.mutation(api.businesses.setSearchPhrases, {
      externalId: "biz-phrases",
      searchPhrases: [
        { id: "phrase-1", suggested: false, text: "coffee west end" },
      ],
      secret: RIGHT_SECRET,
    });
    expect(updated.searchPhrases).toStrictEqual([
      { id: "phrase-1", suggested: false, text: "coffee west end" },
    ]);
  });

  it("gates businesses.setCompetitors", async () => {
    const missing = fresh();
    await expect(
      missing.mutation(api.businesses.setCompetitors, {
        competitors: [],
        externalId: "missing",
        hiddenCompetitorPlaceIds: [],
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.mutation(api.businesses.setCompetitors, {
        competitors: [],
        externalId: "missing",
        hiddenCompetitorPlaceIds: [],
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-rivals");
    const updated = await allowed.mutation(api.businesses.setCompetitors, {
      competitors: [{ placeId: "place-1", source: "pinned" }],
      externalId: "biz-rivals",
      hiddenCompetitorPlaceIds: ["place-2"],
      secret: RIGHT_SECRET,
    });
    expect(updated.competitors).toStrictEqual([
      { placeId: "place-1", source: "pinned" },
    ]);
    expect(updated.hiddenCompetitorPlaceIds).toStrictEqual(["place-2"]);
  });

  it("gates businesses.claimInternal", async () => {
    const missing = fresh();
    await expect(
      missing.mutation(api.businesses.claimInternal, {
        externalIds: ["missing"],
        secret: "",
        userId: "user-1",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.mutation(api.businesses.claimInternal, {
        externalIds: ["missing"],
        secret: WRONG_SECRET,
        userId: "user-1",
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-claim");
    await expect(
      allowed.mutation(api.businesses.claimInternal, {
        externalIds: ["biz-claim"],
        secret: RIGHT_SECRET,
        userId: "user-1",
      })
    ).resolves.toBe(1);
  });

  it("gates businesses.attachOwnerIfUnowned", async () => {
    const missing = fresh();
    await expect(
      missing.mutation(api.businesses.attachOwnerIfUnowned, {
        externalId: "missing",
        secret: "",
        userId: "user-1",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.mutation(api.businesses.attachOwnerIfUnowned, {
        externalId: "missing",
        secret: WRONG_SECRET,
        userId: "user-1",
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await createBusiness(allowed, "biz-attach");
    await expect(
      allowed.mutation(api.businesses.attachOwnerIfUnowned, {
        externalId: "biz-attach",
        secret: RIGHT_SECRET,
        userId: "user-2",
      })
    ).resolves.toBeTruthy();
  });

  it("gates entitlements.listDueMonthly", async () => {
    const missing = fresh();
    await expect(
      missing.query(api.entitlements.listDueMonthly, {
        limit: 1,
        nowIso: "2026-02-01T00:00:00.000Z",
        secret: "",
      })
    ).rejects.toThrow("Unauthorized");
    const wrong = fresh();
    await expect(
      wrong.query(api.entitlements.listDueMonthly, {
        limit: 1,
        nowIso: "2026-02-01T00:00:00.000Z",
        secret: WRONG_SECRET,
      })
    ).rejects.toThrow("Unauthorized");
    const allowed = fresh();
    await allowed.run(async (ctx) => {
      await ctx.db.insert("entitlements", {
        businessExternalId: "biz-due",
        createdAt: "2026-01-01T00:00:00.000Z",
        kind: "report_monthly",
        nextScanAt: "2026-01-02T00:00:00.000Z",
        status: "active",
        updatedAt: "2026-01-01T00:00:00.000Z",
      });
    });
    const rows = await allowed.query(api.entitlements.listDueMonthly, {
      limit: 10,
      nowIso: "2026-02-01T00:00:00.000Z",
      secret: RIGHT_SECRET,
    });
    expect(rows[0]?.businessExternalId).toBe("biz-due");
    expect(rows[0]?.nextScanAt).toBe("2026-01-02T00:00:00.000Z");
  });
});
