import { env as cfEnv } from "cloudflare:workers";

const DEFAULT_API = "https://jobexe-api.onrender.com";

/**
 * Reads a Worker var or secret. `cloudflare:workers` is the documented way to
 * reach bindings/vars inside route handlers and server components; we also fall
 * back to `process.env` so the same code works under a Node preview.
 */
function readEnv(key: string): string {
  try {
    const value = (cfEnv as unknown as Record<string, unknown> | undefined)?.[key];
    if (typeof value === "string" && value) return value;
  } catch {
    // Not running on workerd (for example a plain Node preview build).
  }
  return process.env[key] ?? "";
}

export function apiBase(): string {
  return readEnv("API_URL").replace(/\/+$/, "") || DEFAULT_API;
}

export function apiToken(): string {
  return readEnv("API_TOKEN");
}

export class NotConfiguredError extends Error {}

/** Server-side call to the Render API. The bearer token never leaves the server. */
export async function renderFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = apiToken();
  if (!token) {
    throw new NotConfiguredError(
      "API_TOKEN is not configured on the server. Set it with `wrangler secret put API_TOKEN`."
    );
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(apiBase() + path, { ...init, headers, cache: "no-store" });
}

export async function renderJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await renderFetch(path, init);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = (await res.json()) as { detail?: string; error?: string };
      detail = body.detail ?? body.error ?? detail;
    } catch {
      // keep the status text
    }
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export function jsonError(error: unknown): Response {
  if (error instanceof NotConfiguredError) {
    return Response.json({ error: error.message }, { status: 503 });
  }
  const message = error instanceof Error ? error.message : "Unexpected error";
  return Response.json({ error: message }, { status: 502 });
}
