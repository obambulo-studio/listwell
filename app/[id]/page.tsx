import { notFound } from "next/navigation";
import { z } from "zod";

import { CheckoutReturnRedirect } from "@/components/checkout-return-redirect";
import { ReportClient } from "@/components/report-client";
import { runBusinessCheckBatch } from "@/lib/audit-jobs";
import { resolveReportViewRole } from "@/lib/business-guest-access";
import { businessForPublicView } from "@/lib/business-public";
import { checksForCategory } from "@/lib/checks/registry";
import { pointsFor } from "@/lib/checks/types";
import {
  BUSINESS_KV_TTL_DAYS,
  getBusiness,
  getResearchEntitlement,
  hasAuditKv,
  probeConvexBusinesses,
} from "@/lib/data";
import {
  entitlementVisibleToViewer,
  monthlyResearchVisible,
  reportPeerComparisonVisible,
} from "@/lib/entitlements-access";
import { getReportAccess } from "@/lib/polar-server";
import { reportRouteMetadata } from "@/lib/report-metadata";
import { loadResearchView } from "@/lib/research-load";
import { isFileLikePathId } from "@/lib/site-metadata";
import { buildFallbackSummary, completedCheckSchema } from "@/lib/summaries";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  id: z.string(),
});

const searchParamsSchema = z.object({
  checkout_id: z.union([z.string(), z.array(z.string())]).optional(),
  checkout_retry: z.union([z.string(), z.array(z.string())]).optional(),
  checkout_returned: z.union([z.string(), z.array(z.string())]).optional(),
  listings: z.union([z.string(), z.array(z.string())]).optional(),
  purchase_pending: z.union([z.string(), z.array(z.string())]).optional(),
});

const firstSearchValue = (
  value: string | string[] | undefined
): string | undefined => {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (Array.isArray(value)) {
    return value[0];
  }
  return undefined;
};

const searchFlag = (value: string | string[] | undefined): boolean =>
  firstSearchValue(value) === "1";

const checkStatus = (value: boolean | null): "pass" | "fail" | "error" => {
  if (value === true) {
    return "pass";
  }
  if (value === false) {
    return "fail";
  }
  return "error";
};

export const generateMetadata = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const { id } = paramsSchema.parse(await params);
  return await reportRouteMetadata(
    id,
    getBusiness,
    {
      description: (name) =>
        name
          ? `Visibility report for ${name}.`
          : "This Listwell report could not be found.",
      found: (name) => `${name} report`,
      missing: "Report",
    },
    `/${id}`
  );
};

const ReportPage = async ({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) => {
  const { id } = paramsSchema.parse(await params);
  if (isFileLikePathId(id)) {
    notFound();
  }
  const business = await getBusiness(id);
  if (!business) {
    notFound();
  }

  const search = searchParamsSchema.parse(await searchParams);
  const checkoutId = firstSearchValue(search.checkout_id);
  if (checkoutId) {
    return <CheckoutReturnRedirect checkoutId={checkoutId} businessId={id} />;
  }

  const [access, convexHealth, auditKv, viewRole] = await Promise.all([
    getReportAccess(id),
    probeConvexBusinesses(),
    hasAuditKv(),
    resolveReportViewRole(id),
  ]);
  const reportVariant = viewRole === "owner" ? "owner" : "shared";
  const showKvExpiryNotice = auditKv && convexHealth === "error";
  const checkoutReturned = searchFlag(search.checkout_returned);
  const purchasePending = searchFlag(search.purchase_pending);
  const checkoutRetryId = firstSearchValue(search.checkout_retry);
  const checks = checksForCategory(business.category);
  const batch = await runBusinessCheckBatch(business, {
    reuseStoredQueued: true,
  });
  const completedChecks = checks.flatMap((definition) => {
    const result = batch.results[definition.id];
    if (!result || result.queued) {
      return [];
    }
    return [
      completedCheckSchema.parse({
        channelCategory: definition.channelCategory,
        id: definition.id,
        points: pointsFor(definition, business.category),
        status: checkStatus(result.value),
        title: definition.title,
        ...(result.label ? { label: result.label } : {}),
      }),
    ];
  });
  const summary = buildFallbackSummary(
    completedChecks,
    completedChecks.length === 0 ? "no_completed_checks" : "ai_binding_missing"
  );
  const entitlement = await getResearchEntitlement(id);
  const monthlyResearchStored = monthlyResearchVisible(entitlement);
  const researchVisible = monthlyResearchStored && access.unlocked;
  const research = researchVisible ? await loadResearchView(business) : null;
  const peerComparisonVisible = reportPeerComparisonVisible(access);

  return (
    <ReportClient
      initialBusiness={
        reportVariant === "owner" ? business : businessForPublicView(business)
      }
      checks={checks}
      initialResults={batch.results}
      initialSummary={summary}
      access={
        reportVariant === "owner"
          ? access
          : entitlementVisibleToViewer(access, false)
      }
      checkoutReturned={checkoutReturned}
      checkoutRetryId={checkoutRetryId}
      purchasePending={purchasePending}
      showKvExpiryNotice={showKvExpiryNotice}
      kvExpiryDays={BUSINESS_KV_TTL_DAYS}
      checkJobId={batch.pending.length > 0 ? batch.jobId : undefined}
      openListingsEditor={searchFlag(search.listings)}
      research={research}
      researchVisible={researchVisible}
      monthlyResearchStored={monthlyResearchStored}
      peerComparisonVisible={peerComparisonVisible}
      variant={reportVariant}
    />
  );
};

export default ReportPage;
