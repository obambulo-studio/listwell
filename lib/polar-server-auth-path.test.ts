import { afterEach, describe, expect, it, vi } from "vitest";

import {
  betterAuthSendVerificationOtpPath,
  publicOrigin,
} from "./polar-server";

describe("Better Auth OTP fallback path", () => {
  it("matches the email-otp plugin route", () => {
    expect(betterAuthSendVerificationOtpPath).toBe(
      "/api/auth/email-otp/send-verification-otp"
    );
  });
});

describe(publicOrigin, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps localhost off the production allowlist", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://listwell.dev");
    vi.stubEnv("SITE_URL", "https://listwell.dev");
    const request = new Request("https://listwell.dev/api/checkout", {
      headers: {
        host: "localhost:3000",
        "x-forwarded-proto": "http",
      },
    });
    expect(publicOrigin(request)).toBe("https://listwell.dev");
  });

  it("allows localhost while developing", () => {
    vi.stubEnv("NODE_ENV", "development");
    const request = new Request("http://localhost:3000/api/checkout", {
      headers: { host: "localhost:3000" },
    });
    expect(publicOrigin(request)).toBe("http://localhost:3000");
  });
});
