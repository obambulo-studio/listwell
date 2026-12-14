import { NextResponse } from "next/server";
import { z } from "zod";

import { getSessionUser } from "@/lib/auth";
import { isBusinessOwner } from "@/lib/business-guest-access";
import { getBusiness, getOnceRescanStatus } from "@/lib/data";
import { entitlementVisibleToViewer } from "@/lib/entitlements-access";
import { getReportAccess } from "@/lib/polar-server";
import { entitlementStateSchema } from "@/lib/schema";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  id: z.string(),
});

export const GET = async (
  _request: Request,
  context: { params: Promise<{ id: string }> }
) => {
  const { id } = paramsSchema.parse(await context.params);
  const business = await getBusiness(id);
  if (!business) {
    return NextResponse.json({ error: "Business not found" }, { status: 404 });
  }
  const [access, sessionUser] = await Promise.all([
    getReportAccess(id),
    getSessionUser(),
  ]);
  const viewerIsOwner = await isBusinessOwner(id, sessionUser?.id);
  if (
    viewerIsOwner &&
    access.unlocked &&
    !access.sessionRequired &&
    access.kind === "report_once"
  ) {
    try {
      const onceRescan = await getOnceRescanStatus(id, new Date());
      return NextResponse.json(
        entitlementVisibleToViewer(
          entitlementStateSchema.parse({ ...access, onceRescan }),
          true
        )
      );
    } catch (error) {
      console.error("entitlement: once rescan status unavailable", error);
    }
  }
  return NextResponse.json(entitlementVisibleToViewer(access, viewerIsOwner));
};
