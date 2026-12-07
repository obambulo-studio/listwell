import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { getCloudflareEnv } from "@/lib/audit-env";
import { fetchAuthMutation, isAuthenticated } from "@/lib/auth-server";
import {
  BUSINESS_EDIT_TOKEN_HEADER,
  issueBusinessEditToken,
} from "@/lib/business-edit-token";
import { api } from "@/lib/convex/server";
import {
  createBusiness,
  idListQuerySchema,
  listBusinesses,
  MAX_BULK_IDS,
} from "@/lib/data";
import {
  AUDIT_ROUTE_UNAVAILABLE_ERROR,
  auditKvRateLimitFailClosed,
  evaluateRateLimit,
  rateLimitHttpError,
} from "@/lib/rate-limit-kv";
import { createBusinessRequestSchema } from "@/lib/schema";

export const dynamic = "force-dynamic";

const isAuthed = async (): Promise<boolean> => {
  try {
    return await isAuthenticated();
  } catch {
    return false;
  }
};

export const GET = async (request: Request) => {
  try {
    const blocked = rateLimitHttpError(
      await evaluateRateLimit({
        bucket: "businesses-get",
        env: await getCloudflareEnv(),
        failClosed: auditKvRateLimitFailClosed(),
        maxRequests: 60,
        request,
      }),
      AUDIT_ROUTE_UNAVAILABLE_ERROR
    );
    if (blocked) {
      return NextResponse.json(
        { error: blocked.error },
        { status: blocked.status }
      );
    }
    const url = new URL(request.url);
    const query = idListQuerySchema.parse({
      ids: url.searchParams.get("ids") ?? undefined,
    });
    if (!query.ids) {
      return NextResponse.json([]);
    }
    const ids = query.ids
      .split(",")
      .flatMap((id) => {
        const trimmed = id.trim();
        return trimmed ? [trimmed] : [];
      })
      .slice(0, MAX_BULK_IDS);
    const businesses = await listBusinesses(ids);
    return NextResponse.json(businesses);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Could not load audits" },
      { status: 500 }
    );
  }
};

export const POST = async (request: Request) => {
  try {
    const blocked = rateLimitHttpError(
      await evaluateRateLimit({
        bucket: "businesses-post",
        env: await getCloudflareEnv(),
        failClosed: auditKvRateLimitFailClosed(),
        maxRequests: 15,
        request,
      }),
      AUDIT_ROUTE_UNAVAILABLE_ERROR
    );
    if (blocked) {
      return NextResponse.json(
        { error: blocked.error },
        { status: blocked.status }
      );
    }
    const body: unknown = await request.json();
    const parsed = createBusinessRequestSchema.parse(body);
    const { business, created } = await createBusiness(parsed);
    if (await isAuthed()) {
      try {
        await fetchAuthMutation(api.claims.claim, {
          externalIds: [business.id],
        });
      } catch {
        // Claim is best-effort after a signed-in create.
      }
    }
    if (!created) {
      return NextResponse.json(business);
    }
    const editToken = await issueBusinessEditToken(business.id);
    return NextResponse.json(business, {
      headers: { [BUSINESS_EDIT_TOKEN_HEADER]: editToken },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Invalid business" }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Could not save this audit" },
      { status: 500 }
    );
  }
};
