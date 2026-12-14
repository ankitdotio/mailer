import { ApiError, type ApiErrorCode } from "@/lib/api";
import type { RecipientApi } from "./types";

/**
 * Public recipient endpoints on the API host. No credentials, no cookies: the signed token in the
 * path authorizes exactly one recipient's preferences with one sender. The API rate-limits by token
 * and IP, and validates the signature, organization and contact on every call.
 */
const BASE = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.mailer.example").replace(/\/$/, "");

async function req<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const key = (body as { idempotencyKey?: string } | undefined)?.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1/public${path}`, {
      method,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      headers: { Accept: "application/json", ...(body !== undefined && { "Content-Type": "application/json" }), ...(key && { "Idempotency-Key": key }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network", "We couldn't connect. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data?.error?.code as ApiErrorCode) ?? (res.status === 404 ? "token_invalid" : res.status === 410 ? "token_expired" : res.status === 429 ? "rate_limited" : "server"), data?.error?.message ?? "Something went wrong on our side.");
  return data as T;
}

const t = (token: string) => encodeURIComponent(token);

export const httpRecipientApi: RecipientApi = {
  mode: "http",
  context: (token) => req("GET", `/recipients/${t(token)}`),
  unsubscribe: (token, input) => req("POST", `/recipients/${t(token)}/unsubscribe`, input),
  updatePreferences: (token, input) => req("PUT", `/recipients/${t(token)}/preferences`, input),
  resubscribe: (token, input) => req("POST", `/recipients/${t(token)}/resubscribe`, input),
  requestNewLink: (token) => req("POST", `/recipients/${t(token)}/renew`, {}),
};
