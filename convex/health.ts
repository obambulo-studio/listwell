import { v } from "convex/values";

import { query } from "./_generated/server";
import { requireInternalSecret } from "./lib/internal";

export const runInternalPing = (secret: string): { ok: true } => {
  requireInternalSecret(secret);
  return { ok: true };
};

export const internalPing = query({
  args: { secret: v.string() },
  handler: (_ctx, args) => runInternalPing(args.secret),
  returns: v.object({
    ok: v.literal(true),
  }),
});
