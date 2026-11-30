import { z } from "zod";

const convexQueryResponseSchema = z.object({
  status: z.enum(["success", "error"]),
});

const productionConvexUrlSchema = z.object({
  vars: z.object({
    NEXT_PUBLIC_CONVEX_URL: z.url(),
  }),
});

const GET_BY_EXTERNAL_ID_EXPORT = "export const getByExternalId = query(";

const PROBE_EXTERNAL_ID = "listwell-deploy-guard";

export const parseJsonc = (source: string): unknown => {
  const withoutComments = source
    .replaceAll(/\/\*[\s\S]*?\*\//gu, "")
    .replaceAll(/^\s*\/\/.*$/gmu, "")
    .replaceAll(/,(?=\s*[}\]])/gu, "");
  const parsed: unknown = JSON.parse(withoutComments);
  return parsed;
};

export const productionConvexUrlFromWrangler = (source: string): string => {
  const parsed = productionConvexUrlSchema.parse(parseJsonc(source));
  const url = new URL(parsed.vars.NEXT_PUBLIC_CONVEX_URL);
  if (url.protocol !== "https:") {
    throw new Error("Production NEXT_PUBLIC_CONVEX_URL must be an https URL.");
  }
  return url.origin;
};

const readBalancedObject = (source: string, openBrace: number): string => {
  let depth = 0;
  for (let index = openBrace; index < source.length; index += 1) {
    const character = source[index];
    if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBrace + 1, index);
      }
    }
  }
  throw new Error("getByExternalId args object is not closed.");
};

const secretValueIsRequired = (value: string): boolean => {
  const trimmed = value.trim();
  if (trimmed.startsWith("v.optional(")) {
    return false;
  }
  return !trimmed.includes(".optional(");
};

const secretPropertyIsRequired = (argsBody: string): boolean => {
  const match = /\bsecret\s*:/u.exec(argsBody);
  if (!match || match.index === undefined) {
    return false;
  }
  const valueStart = match.index + match[0].length;
  let depth = 0;
  let value = "";
  for (let index = valueStart; index < argsBody.length; index += 1) {
    const character = argsBody[index];
    if (character === "(" || character === "{" || character === "[") {
      depth += 1;
    } else if (character === ")" || character === "}" || character === "]") {
      depth -= 1;
    }
    if (character === "," && depth === 0) {
      break;
    }
    value += character;
  }
  return secretValueIsRequired(value);
};

export const getByExternalIdRequiresSecret = (source: string): boolean => {
  const exportIndex = source.indexOf(GET_BY_EXTERNAL_ID_EXPORT);
  if (exportIndex === -1) {
    throw new Error("convex/businesses.ts is missing getByExternalId.");
  }
  const argsIndex = source.indexOf("args:", exportIndex);
  if (argsIndex === -1) {
    throw new Error("getByExternalId is missing args.");
  }
  const openBrace = source.indexOf("{", argsIndex);
  if (openBrace === -1) {
    throw new Error("getByExternalId args are not an object.");
  }
  return secretPropertyIsRequired(readBalancedObject(source, openBrace));
};

export const convexQueryWasRejected = (body: unknown): boolean => {
  const parsed = convexQueryResponseSchema.parse(body);
  return parsed.status === "error";
};

export const productionGuardMessage = (input: {
  callWithoutSecretRejected: boolean;
  hostname: string;
  localRequiresSecret: boolean;
}): { message: string; ok: boolean } => {
  const behaviour = input.callWithoutSecretRejected ? "rejected" : "accepted";
  if (input.localRequiresSecret === input.callWithoutSecretRejected) {
    return {
      message: `Production Convex at ${input.hostname} matches this source: getByExternalId without a secret was ${behaviour}.`,
      ok: true,
    };
  }
  if (input.localRequiresSecret) {
    return {
      message: `Production Convex at ${input.hostname} accepted getByExternalId without a secret, but this source requires secret. Refusing to deploy the Worker.`,
      ok: false,
    };
  }
  return {
    message: `Production Convex at ${input.hostname} rejected getByExternalId without a secret, but this source does not require secret. Refusing to deploy the Worker.`,
    ok: false,
  };
};

export const probeGetByExternalIdWithoutSecret = async (
  convexUrl: string
): Promise<boolean> => {
  const endpoint = new URL("/api/query", convexUrl);
  const response = await fetch(endpoint, {
    body: JSON.stringify({
      args: { externalId: PROBE_EXTERNAL_ID },
      format: "json",
      path: "businesses:getByExternalId",
    }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });
  const raw = await response.text();
  let body: unknown;
  try {
    const parsed: unknown = JSON.parse(raw);
    body = parsed;
  } catch {
    throw new Error(
      "Production Convex query returned a non-JSON response. Refusing to deploy the Worker."
    );
  }
  try {
    return convexQueryWasRejected(body);
  } catch {
    throw new Error(
      "Production Convex query returned an unexpected response. Refusing to deploy the Worker."
    );
  }
};
