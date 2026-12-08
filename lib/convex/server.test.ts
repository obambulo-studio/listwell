import { ConvexHttpClient } from "convex/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const secret = "canary-secret-do-not-log";

const loggedText = (calls: readonly (readonly unknown[])[]): string =>
  calls
    .flat()
    .map((part) => {
      if (typeof part === "string") {
        return part;
      }
      if (part instanceof Error) {
        return part.message;
      }
      return JSON.stringify(part);
    })
    .join("\n");

describe("convex internal wrappers", () => {
  const { env } = process;
  const querySpy = vi.spyOn(ConvexHttpClient.prototype, "query");
  const mutationSpy = vi.spyOn(ConvexHttpClient.prototype, "mutation");
  const actionSpy = vi.spyOn(ConvexHttpClient.prototype, "action");

  beforeEach(() => {
    vi.resetModules();
    querySpy.mockReset();
    mutationSpy.mockReset();
    actionSpy.mockReset();
    process.env = { ...env, INTERNAL_API_SECRET: secret };
  });

  afterEach(() => {
    process.env = env;
    querySpy.mockReset();
    mutationSpy.mockReset();
    actionSpy.mockReset();
    vi.spyOn(console, "error").mockRestore();
  });

  it("logs a secret rejection with the function name and not the secret", async () => {
    querySpy.mockRejectedValue(new Error(`Unauthorized ${secret}`));
    const errorLog = vi.spyOn(console, "error").mockReturnValue();
    const { api, convexQuery } = await import("./server");
    await expect(convexQuery(api.health.internalPing, {})).rejects.toThrow(
      /Unauthorized/u
    );
    expect(errorLog).toHaveBeenCalledExactlyOnceWith(
      "internal secret rejected by Convex",
      "health:internalPing"
    );
    expect(loggedText(errorLog.mock.calls)).not.toContain(secret);
  });

  it("does not treat a redacted Server Error as a secret rejection", async () => {
    querySpy.mockRejectedValue(
      new Error("[Request ID: 410e412ea1f5ee36] Server Error")
    );
    const errorLog = vi.spyOn(console, "error").mockReturnValue();
    const { api, convexQuery } = await import("./server");
    await expect(convexQuery(api.health.internalPing, {})).rejects.toThrow(
      /Server Error/u
    );
    expect(errorLog).not.toHaveBeenCalled();
    expect(loggedText(errorLog.mock.calls)).not.toContain(secret);
  });

  it("logs mutation and action rejections without the secret", async () => {
    mutationSpy.mockRejectedValue(new Error("Unauthorized"));
    actionSpy.mockRejectedValue(new Error("Unauthorized"));
    const errorLog = vi.spyOn(console, "error").mockReturnValue();
    const { api, convexAction, convexMutation } = await import("./server");
    await expect(
      convexMutation(api.checkSnapshots.claim, {
        fingerprint: "probe",
        forceFresh: false,
      })
    ).rejects.toThrow(/^Unauthorized$/u);
    await expect(
      convexAction(api.users.createSignInOtp, { email: "probe@example.com" })
    ).rejects.toThrow(/^Unauthorized$/u);
    expect(errorLog.mock.calls).toStrictEqual([
      ["internal secret rejected by Convex", "checkSnapshots:claim"],
      ["internal secret rejected by Convex", "users:createSignInOtp"],
    ]);
    expect(loggedText(errorLog.mock.calls)).not.toContain(secret);
  });
});
