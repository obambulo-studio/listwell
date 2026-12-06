import { ConvexHttpClient } from "convex/browser";
import { getFunctionName } from "convex/server";
import type {
  FunctionArgs,
  FunctionReference,
  FunctionReturnType,
} from "convex/server";
import { z } from "zod";

import { getCloudflareEnv } from "@/lib/cloudflare-env";

export { api } from "../../convex/_generated/api";

const optionalSecret = z.string().min(1).optional();

const readSecret = (value: unknown): string | undefined => {
  const parsed = optionalSecret.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

let client: ConvexHttpClient | null = null;

const getConvexUrl = (): string => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL is not configured");
  }
  return url;
};

export const getConvexClient = (): ConvexHttpClient => {
  if (!client) {
    client = new ConvexHttpClient(getConvexUrl());
  }
  return client;
};

const internalSecret = async (): Promise<string> => {
  const workerEnv = await getCloudflareEnv();
  const secret =
    readSecret(workerEnv?.INTERNAL_API_SECRET) ??
    readSecret(process.env.INTERNAL_API_SECRET);
  if (!secret) {
    throw new Error("INTERNAL_API_SECRET is not configured");
  }
  return secret;
};

const thrownMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "";

// requireInternalSecret throws "Unauthorized". Production Convex redacts
// that to "[Request ID: ...] Server Error", which is also every other
// failure, so only the original message is safe to treat as a mismatch.
const isInternalSecretRejection = (error: unknown): boolean =>
  /\bUnauthorized\b/u.test(thrownMessage(error));

const logInternalSecretRejection = (
  reference: FunctionReference<"query" | "mutation" | "action">
): void => {
  console.error(
    "internal secret rejected by Convex",
    getFunctionName(reference)
  );
};

const callInternal = async <Result>(
  reference: FunctionReference<"query" | "mutation" | "action">,
  run: (secret: string) => Promise<Result>
): Promise<Result> => {
  const secret = await internalSecret();
  try {
    return await run(secret);
  } catch (error) {
    if (isInternalSecretRejection(error)) {
      logInternalSecretRejection(reference);
    }
    throw error;
  }
};

export const convexQuery = <Query extends FunctionReference<"query">>(
  query: Query,
  args: Omit<FunctionArgs<Query>, "secret">
): Promise<FunctionReturnType<Query>> =>
  callInternal(query, (secret) =>
    getConvexClient().query(query, {
      ...args,
      secret,
    } as FunctionArgs<Query>)
  );

export const convexPublicQuery = <Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query>
): Promise<FunctionReturnType<Query>> => getConvexClient().query(query, args);

export const convexMutation = <Mutation extends FunctionReference<"mutation">>(
  mutation: Mutation,
  args: Omit<FunctionArgs<Mutation>, "secret">
): Promise<FunctionReturnType<Mutation>> =>
  callInternal(mutation, (secret) =>
    getConvexClient().mutation(mutation, {
      ...args,
      secret,
    } as FunctionArgs<Mutation>)
  );

export const convexAction = <Action extends FunctionReference<"action">>(
  action: Action,
  args: Omit<FunctionArgs<Action>, "secret">
): Promise<FunctionReturnType<Action>> =>
  callInternal(action, (secret) =>
    getConvexClient().action(action, {
      ...args,
      secret,
    } as FunctionArgs<Action>)
  );
