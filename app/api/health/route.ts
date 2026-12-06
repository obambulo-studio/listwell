import { NextResponse } from "next/server";
import { z } from "zod";

import { getAuditEngineEnv, lookupProvidersFromEnv } from "@/lib/audit-env";
import { api, convexQuery } from "@/lib/convex/server";
import { hasAuditKv, probeConvexBusinesses } from "@/lib/data";

export const dynamic = "force-dynamic";

const healthResponseSchema = z.object({
  convex: z.enum(["ok", "error"]),
  internalSecret: z.enum(["ok", "rejected"]),
  lookups: z.object({
    apple: z.boolean(),
    google: z.boolean(),
    osm: z.literal(true),
  }),
  ok: z.boolean(),
  storage: z.object({
    auditKv: z.boolean(),
    d1: z.literal(false),
  }),
});

const internalPingSchema = z.object({
  ok: z.literal(true),
});

const readyCacheControl = "public, max-age=30, stale-while-revalidate=60";

const probeInternalSecret = async (): Promise<"ok" | "rejected"> => {
  try {
    const result = await convexQuery(api.health.internalPing, {});
    return internalPingSchema.safeParse(result).success ? "ok" : "rejected";
  } catch {
    return "rejected";
  }
};

export const readListwellHealth = async () => {
  const [convex, auditKv, env, internalSecret] = await Promise.all([
    probeConvexBusinesses(),
    hasAuditKv(),
    getAuditEngineEnv(),
    probeInternalSecret(),
  ]);
  const lookups = lookupProvidersFromEnv(env);
  return healthResponseSchema.parse({
    convex,
    internalSecret,
    lookups,
    ok: auditKv && lookups.osm,
    storage: {
      auditKv,
      d1: false,
    },
  });
};

export const GET = async () => {
  const health = await readListwellHealth();
  const rejected = health.internalSecret === "rejected";
  return NextResponse.json(health, {
    headers: {
      "Cache-Control": rejected ? "no-store" : readyCacheControl,
    },
    status: rejected ? 503 : 200,
  });
};
