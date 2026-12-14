import { businessSchema } from "./schema";
import type { Business } from "./schema";

/** Strip account linkage before showing a report to anonymous viewers. */
export const businessForPublicView = (business: Business): Business =>
  businessSchema.parse({
    ...business,
    userId: null,
  });

const publicBusinessSchema = businessSchema.omit({ userId: true });

/** Public audit fields. The owner id is not part of this response. */
export const businessForUnauthenticatedResponse = (business: Business) =>
  publicBusinessSchema.parse(business);
