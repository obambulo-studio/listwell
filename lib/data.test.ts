import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { businessForUnauthenticatedResponse } from "./business-public";
import { persistedCategoryLabel, resolveTypedCategory } from "./category";
import {
  businessFromCreateRequest,
  createBusiness,
  getActiveEntitlementOwner,
  getBusiness,
  probeConvexBusinesses,
} from "./data";

const withConvexUnreachable = (): void => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(
    new TypeError("Failed to fetch")
  );
};

describe("anonymous audit store", () => {
  it("builds a business document from a create request", () => {
    const business = businessFromCreateRequest({
      category: "food",
      id: "audit-1",
      locations: [{ address: "West End, Brisbane", name: "Blackstar Coffee" }],
      name: "Blackstar Coffee",
      websiteUrl: "example.com",
    });
    expect(business.id).toBe("audit-1");
    expect(business.websiteUrl).toBe("https://example.com/");
    expect(business.locations[0]?.address).toBe("West End, Brisbane");
    expect(business.userId).toBeNull();
    expect(business.categoryLabel).toBeNull();
  });

  it("omits the owner id from the public business response", () => {
    const business = businessFromCreateRequest({
      category: "food",
      id: "audit-1",
      locations: [{ address: "West End, Brisbane", name: "Blackstar Coffee" }],
      name: "Blackstar Coffee",
      websiteUrl: "example.com",
    });
    const visible = businessForUnauthenticatedResponse({
      ...business,
      userId: "user_1",
    });
    expect(visible.name).toBe("Blackstar Coffee");
    expect(Object.hasOwn(visible, "userId")).toBeFalsy();
  });

  it("keeps a typed category label beside the other scoring bucket", () => {
    const choice = resolveTypedCategory("florist");
    expect(choice).toStrictEqual({ categoryId: "retail", label: "Florist" });
    const business = businessFromCreateRequest({
      category: choice.categoryId,
      categoryLabel: persistedCategoryLabel(choice),
      id: "audit-florist",
      locations: [],
      name: "Stem",
    });
    expect(business.category).toBe("retail");
    expect(business.categoryLabel).toBe("Florist");
    expect(resolveTypedCategory("Food and drink")).toStrictEqual({
      categoryId: "food",
      label: "Food and drink",
    });
    expect(
      persistedCategoryLabel({
        categoryId: "food",
        label: "Food and drink",
      })
    ).toBeNull();
  });

  describe("when Convex is unreachable", () => {
    beforeEach(() => {
      withConvexUnreachable();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("does not save a KV-only audit when Convex create fails", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const id = "audit-convex-down";
      await expect(
        createBusiness({
          category: "food",
          id,
          locations: [
            { address: "West End, Brisbane", name: "Blackstar Coffee" },
          ],
          name: "Blackstar Coffee",
          websiteUrl: "https://example.com",
        })
      ).rejects.toThrow("Could not save this audit");
      const logged = errorSpy.mock.calls.flat().map((value) => {
        if (value instanceof Error) {
          return value.message;
        }
        return String(value);
      });
      expect(logged.join("\n")).toContain(
        "businesses.create Convex call failed"
      );
      const secret = process.env.INTERNAL_API_SECRET ?? "";
      const leaked =
        secret.length > 0 && logged.some((line) => line.includes(secret));
      expect(leaked).toBeFalsy();
      await expect(getBusiness(id)).resolves.toBeNull();
    });

    it("marks entitlements unavailable when Convex is down", async () => {
      const owner = await getActiveEntitlementOwner("missing");
      expect(owner).toStrictEqual({ backendAvailable: false });
      await expect(probeConvexBusinesses()).resolves.toBe("error");
    });
  });

  it("logs a Convex probe failure on one line and redacts the secret", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "listwell-test-internal-secret");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new Error("request failed listwell-test-internal-secret")
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(probeConvexBusinesses()).resolves.toBe("error");
      const logged = errorSpy.mock.calls
        .map((call) => call.map(String).join(" "))
        .join("\n");
      expect(logged).toContain(
        "probeConvexBusinesses failed: request failed [redacted]"
      );
      expect(logged).not.toContain("listwell-test-internal-secret");
      expect(
        logged
          .split("\n")
          .filter((line) => line.includes("probeConvexBusinesses failed"))
      ).toHaveLength(1);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  });
});
