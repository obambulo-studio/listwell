import { createClient } from "@convex-dev/better-auth";
import type { GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";
import { emailOTP } from "better-auth/plugins/email-otp";

import { SIGN_IN_CODE_EXPIRES_MINUTES } from "../emails/auth-code";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { env } from "./_generated/server";
import authConfig from "./auth.config";
import { sendSignInCode } from "./lib/email";

export const authComponent = createClient<DataModel>(components.betterAuth);

const authSiteUrl = (): string => {
  const url = env.SITE_URL;
  if (!url) {
    throw new Error("SITE_URL is not configured on Convex");
  }
  return url.replace(/\/$/u, "");
};

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const siteUrl = authSiteUrl();
  return betterAuth({
    baseURL: siteUrl,
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: false,
    },
    plugins: [
      emailOTP({
        changeEmail: {
          enabled: true,
        },
        expiresIn: SIGN_IN_CODE_EXPIRES_MINUTES * 60,
        async sendVerificationOTP({ email, otp, type }) {
          const sent = await sendSignInCode(email, otp, siteUrl, type);
          if (!sent) {
            throw new Error("Could not send a code");
          }
        },
      }),
      convex({ authConfig }),
    ],
    // Database storage uses the component rateLimit table. Memory storage
    // would stay on one isolate and reset when that isolate goes away.
    rateLimit: {
      enabled: true,
      storage: "database",
    },
    trustedOrigins: [siteUrl],
  });
};

export const { getAuthUser } = authComponent.clientApi();
