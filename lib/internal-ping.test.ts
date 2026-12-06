import { afterEach, describe, expect, it } from "vitest";

import { runInternalPing } from "../convex/health";

const originalSecret = process.env.INTERNAL_API_SECRET;

const restoreSecret = (): void => {
  if (originalSecret === undefined) {
    Reflect.deleteProperty(process.env, "INTERNAL_API_SECRET");
    return;
  }
  process.env.INTERNAL_API_SECRET = originalSecret;
};

describe("health.internalPing", () => {
  afterEach(() => {
    restoreSecret();
  });

  it("returns ok when the secret matches", () => {
    process.env.INTERNAL_API_SECRET = "right-secret";
    expect(runInternalPing("right-secret")).toStrictEqual({ ok: true });
  });

  it("rejects the wrong secret without echoing it", () => {
    process.env.INTERNAL_API_SECRET = "right-secret";
    expect(() => runInternalPing("wrong-secret")).toThrow(/^Unauthorized$/u);
  });

  it("rejects when the Convex secret is missing", () => {
    Reflect.deleteProperty(process.env, "INTERNAL_API_SECRET");
    expect(() => runInternalPing("attempted-secret")).toThrow(
      /^Unauthorized$/u
    );
  });
});
