import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  convexQueryWasRejected,
  getByExternalIdRequiresSecret,
  parseJsonc,
  productionConvexUrlFromWrangler,
  productionGuardMessage,
} from "./convex-deploy-guard";

const packageScriptsSchema = z.object({
  scripts: z.object({
    "build:cf:production": z.string(),
    "convex:guard-production": z.string(),
    "deploy:cf": z.string(),
  }),
});

const querySource = (args: string, handler = ""): string =>
  `export const getByExternalId = query({\n  args: { ${args} },\n  handler: async () => {\n    ${handler}\n  },\n});\n`;

describe("production Convex deploy guard", () => {
  it("reads the production Convex URL from wrangler vars", () => {
    const source = `{
      // runtime public URL
      "vars": {
        "NEXT_PUBLIC_CONVEX_URL": "https://fine-elephant-894.ap-southeast-2.convex.cloud",
      },
      "previews": {
        "vars": {
          "NEXT_PUBLIC_CONVEX_URL": "https://preview.example.convex.cloud",
        },
      },
    }`;
    expect(productionConvexUrlFromWrangler(source)).toBe(
      "https://fine-elephant-894.ap-southeast-2.convex.cloud"
    );
  });

  it("rejects a non-https production Convex URL", () => {
    const source = `{
      "vars": { "NEXT_PUBLIC_CONVEX_URL": "http://example.test" },
    }`;
    expect(() => productionConvexUrlFromWrangler(source)).toThrow(/https URL/u);
  });

  it("strips jsonc comments before reading wrangler", () => {
    const parsed = parseJsonc(`{
      // comment
      "vars": { "ok": true, },
    }`);
    expect(parsed).toStrictEqual({ vars: { ok: true } });
  });

  it("treats a required secret argument as part of the contract", () => {
    expect(
      getByExternalIdRequiresSecret(
        querySource("externalId: v.string(), secret: v.string()")
      )
    ).toBeTruthy();
    expect(
      getByExternalIdRequiresSecret(
        querySource("externalId: v.string()", 'const secret = "not-a-secret";')
      )
    ).toBeFalsy();
  });

  it("treats an optional secret argument as not required", () => {
    expect(
      getByExternalIdRequiresSecret(
        querySource("externalId: v.string(), secret: v.optional(v.string())")
      )
    ).toBeFalsy();
    expect(
      getByExternalIdRequiresSecret(
        querySource("secret: v.string().optional(), externalId: v.string()")
      )
    ).toBeFalsy();
  });

  it("reads the committed getByExternalId contract", () => {
    const source = readFileSync(
      path.join(import.meta.dirname, "../convex/businesses.ts"),
      "utf-8"
    );
    expect(getByExternalIdRequiresSecret(source)).toBeTruthy();
  });

  it("throws when getByExternalId is missing", () => {
    expect(() =>
      getByExternalIdRequiresSecret("export const other = 1;")
    ).toThrow(/missing getByExternalId/u);
  });

  it("classifies Convex query responses without reading their values", () => {
    expect(
      convexQueryWasRejected({ status: "success", value: null })
    ).toBeFalsy();
    expect(
      convexQueryWasRejected({
        errorMessage: "Server Error",
        status: "error",
      })
    ).toBeTruthy();
  });

  it("fails the build when live functions still accept a call the source rejects", () => {
    const result = productionGuardMessage({
      callWithoutSecretRejected: false,
      hostname: "fine-elephant-894.ap-southeast-2.convex.cloud",
      localRequiresSecret: true,
    });
    expect(result.ok).toBeFalsy();
    expect(result.message).toMatch(
      /accepted getByExternalId without a secret/u
    );
    expect(result.message).toMatch(/Refusing to deploy the Worker/u);
    expect(result.message).not.toMatch(/not-a-secret|deploy key|eyJ/u);
  });

  it("fails the build when live functions reject a call the source allows", () => {
    const result = productionGuardMessage({
      callWithoutSecretRejected: true,
      hostname: "fine-elephant-894.ap-southeast-2.convex.cloud",
      localRequiresSecret: false,
    });
    expect(result.ok).toBeFalsy();
    expect(result.message).toMatch(
      /rejected getByExternalId without a secret/u
    );
  });

  it("passes when the live call matches the source contract", () => {
    expect(
      productionGuardMessage({
        callWithoutSecretRejected: false,
        hostname: "fine-elephant-894.ap-southeast-2.convex.cloud",
        localRequiresSecret: false,
      }).ok
    ).toBeTruthy();
    expect(
      productionGuardMessage({
        callWithoutSecretRejected: true,
        hostname: "fine-elephant-894.ap-southeast-2.convex.cloud",
        localRequiresSecret: true,
      }).ok
    ).toBeTruthy();
  });

  it("keeps the production build as convex deploy, then the guard", () => {
    const packageJson = readFileSync(
      path.join(import.meta.dirname, "../package.json"),
      "utf-8"
    );
    const parsed: unknown = JSON.parse(packageJson);
    const scripts = packageScriptsSchema.parse(parsed);
    expect(scripts.scripts["build:cf:production"]).toBe(
      "npx convex deploy --cmd 'bun run build:cf' && bun run convex:guard-production"
    );
    expect(scripts.scripts["deploy:cf"]).toBe(
      "npx wrangler deploy --config dist/server/wrangler.json --keep-vars"
    );
    expect(scripts.scripts["convex:guard-production"]).toBe(
      "bun scripts/guard-convex-production.mjs"
    );
  });
});
