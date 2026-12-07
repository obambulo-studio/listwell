import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  assessInternalSecretProbe,
  gatedInternalSecretProbes,
  getByExternalIdRequiresSecret,
  probeGetByExternalIdWithoutSecret,
  productionConvexUrlFromWrangler,
  productionGuardMessage,
  redactGuardText,
} from "../lib/convex-deploy-guard.ts";

const root = path.join(import.meta.dirname, "..");
const businessesSource = readFileSync(
  path.join(root, "convex", "businesses.ts"),
  "utf-8"
);
const wranglerSource = readFileSync(path.join(root, "wrangler.jsonc"), "utf-8");
const convexUrl = productionConvexUrlFromWrangler(wranglerSource);
const { hostname } = new URL(convexUrl);
const localRequiresSecret = getByExternalIdRequiresSecret(businessesSource);
const callWithoutSecretRejected =
  await probeGetByExternalIdWithoutSecret(convexUrl);
const result = productionGuardMessage({
  callWithoutSecretRejected,
  hostname,
  localRequiresSecret,
});

console.log(result.message);
if (!result.ok) {
  process.exitCode = 1;
}

const deployKey = process.env.CONVEX_DEPLOY_KEY;
if (deployKey) {
  for (const probe of gatedInternalSecretProbes) {
    const run = spawnSync(
      "npx",
      [
        "--no-install",
        "convex",
        "run",
        probe.path,
        JSON.stringify(probe.args),
        "--typecheck",
        "disable",
        "--codegen",
        "disable",
      ],
      {
        cwd: root,
        encoding: "utf-8",
        env: process.env,
      }
    );
    const output = redactGuardText(`${run.stdout ?? ""}\n${run.stderr ?? ""}`, [
      deployKey,
      process.env.INTERNAL_API_SECRET,
    ]);
    const assessed = assessInternalSecretProbe({
      output,
      status: run.status,
    });
    if (!assessed.ok) {
      console.error(
        `Internal-secret probe for ${probe.path} failed. Expected Unauthorized. ${assessed.detail}`
      );
      process.exitCode = 1;
    }
  }
} else {
  console.error(
    "Convex deploy key is not set, so the internal-secret probe cannot run. Refusing to deploy the Worker."
  );
  process.exitCode = 1;
}
