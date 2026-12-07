import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.join(import.meta.dirname, "..");

const businessRoutes = [
  "app/api/businesses/route.ts",
  "app/api/businesses/[id]/checks/route.ts",
  "app/api/businesses/[id]/checks/[checkId]/route.ts",
  "app/api/businesses/[id]/competitors/route.ts",
  "app/api/businesses/[id]/peers/route.ts",
  "app/api/businesses/[id]/rescan/route.ts",
  "app/api/businesses/[id]/share/route.ts",
  "app/api/businesses/[id]/summary/route.ts",
];

describe("business create edit tokens", () => {
  it("does not replace an edit token when the audit already exists", () => {
    const source = readFileSync(
      path.join(repoRoot, "app/api/businesses/route.ts"),
      "utf-8"
    );
    const guard = source.indexOf("if (!created)");
    const issue = source.indexOf("issueBusinessEditToken(business.id)");
    expect(guard).toBeGreaterThan(-1);
    expect(issue).toBeGreaterThan(guard);
  });
});

describe("business route rate limits", () => {
  it.each(businessRoutes)(
    "%s fails closed when AUDIT_KV is missing outside local development",
    (route) => {
      const source = readFileSync(path.join(repoRoot, route), "utf-8");
      expect(source).toContain("auditKvRateLimitFailClosed()");
      expect(source).toContain("rateLimitHttpError(");
      expect(source).not.toContain("failClosed: false");
      expect(source).not.toContain("Boolean(env?.AUDIT_KV)");
      expect(source).not.toContain("{ status: 429 }");
    }
  );
});
