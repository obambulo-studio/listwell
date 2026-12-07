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

/** Dummy value passed to gated functions. It is not a deploy key or the internal secret. */
export const DEPLOY_GUARD_DUMMY_SECRET = "listwell-deploy-guard";

const DEPLOY_GUARD_EXTERNAL_ID = "listwell-deploy-guard";

export interface GatedInternalSecretProbe {
  args: Record<string, unknown>;
  path: string;
}

export const gatedInternalSecretProbes: readonly GatedInternalSecretProbe[] = [
  {
    args: {
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:getByExternalId",
  },
  {
    args: {
      externalIds: [DEPLOY_GUARD_EXTERNAL_ID],
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:listByExternalIds",
  },
  {
    args: {
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:getOwnerId",
  },
  {
    args: {
      category: "food",
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      name: "Listwell deploy guard",
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:create",
  },
  {
    args: {
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:update",
  },
  {
    args: {
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      searchPhrases: [],
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:setSearchPhrases",
  },
  {
    args: {
      competitors: [],
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      hiddenCompetitorPlaceIds: [],
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "businesses:setCompetitors",
  },
  {
    args: {
      externalIds: [DEPLOY_GUARD_EXTERNAL_ID],
      secret: DEPLOY_GUARD_DUMMY_SECRET,
      userId: DEPLOY_GUARD_EXTERNAL_ID,
    },
    path: "businesses:claimInternal",
  },
  {
    args: {
      externalId: DEPLOY_GUARD_EXTERNAL_ID,
      secret: DEPLOY_GUARD_DUMMY_SECRET,
      userId: DEPLOY_GUARD_EXTERNAL_ID,
    },
    path: "businesses:attachOwnerIfUnowned",
  },
  {
    args: {
      limit: 1,
      nowIso: "2026-01-01T00:00:00.000Z",
      secret: DEPLOY_GUARD_DUMMY_SECRET,
    },
    path: "entitlements:listDueMonthly",
  },
];

const stripAnsi = (value: string): string =>
  value.replaceAll(
    new RegExp(`${String.fromCodePoint(27)}\\[[0-9;]*m`, "gu"),
    ""
  );

export const redactGuardText = (
  text: string,
  secrets: readonly (string | undefined)[]
): string => {
  let redacted = text;
  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      redacted = redacted.replaceAll(secret, "[redacted]");
    }
  }
  return redacted;
};

/** The thrown Convex error, after the CLI's Uncaught Error wrapper. */
export const thrownConvexErrorMessage = (output: string): string | null => {
  const plain = stripAnsi(output);
  const match = /Uncaught (?:[A-Za-z]*Error): (?<message>[^\n\r]+)/u.exec(
    plain
  );
  const message = match?.groups?.message?.trim();
  if (message === undefined || message.length === 0) {
    return null;
  }
  return message;
};

export const assessInternalSecretProbe = (input: {
  output: string;
  status: number | null;
}): { detail: string; ok: boolean } => {
  // `npx convex run` authenticates with the deploy key, so Convex returns the
  // thrown message. A redacted "Server Error" means that message was hidden,
  // which is not proof the gate returned Unauthorized.
  const message = thrownConvexErrorMessage(input.output);
  if (input.status !== 0 && message === "Unauthorized") {
    return { detail: "Unauthorized", ok: true };
  }
  if (input.status === 0) {
    return {
      detail: "the function accepted the dummy secret",
      ok: false,
    };
  }
  if (message === null) {
    return {
      detail: "Convex did not return an error message",
      ok: false,
    };
  }
  return { detail: message, ok: false };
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
