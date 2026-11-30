import { readFileSync } from "node:fs";
import path from "node:path";

import {
  getByExternalIdRequiresSecret,
  probeGetByExternalIdWithoutSecret,
  productionConvexUrlFromWrangler,
  productionGuardMessage,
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
