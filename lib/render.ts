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

const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [1500, 3000, 5000, 8000, 12000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(attempt: number, res?: Response): number {
  const header = res?.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 12000);
    }
  }
  return RETRY_DELAYS_MS[attempt] ?? 12000;
}

/**
 * Server-side call to the Render API. The bearer token never leaves the server.
 *
 * The free Render service sleeps when idle and can answer 502/503 for a short
 * while it boots. Safe reads (GET/HEAD) are retried with backoff so the first
 * dashboard load rides out the cold start instead of surfacing a 502. Writes
 * are never retried here because repeating them could double-create drafts.
 */
export async function renderFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = apiToken();
  if (!token) {
    throw new NotConfiguredError(
      "API_TOKEN is not configured on the server. Set it with `wrangler secret put API_TOKEN`."
    );
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);

  const method = (init.method ?? "GET").toUpperCase();
  const canRetry = method === "GET" || method === "HEAD";
  const maxAttempts = canRetry ? RETRY_DELAYS_MS.length + 1 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetch(apiBase() + path, { ...init, headers, cache: "no-store" });
      if (!canRetry || !RETRYABLE_STATUSES.has(res.status) || attempt === maxAttempts - 1) {
        return res;
      }
      await res.body?.cancel().catch(() => undefined);
      await sleep(retryDelay(attempt, res));
    } catch (error) {
      lastError = error;
      if (!canRetry || attempt === maxAttempts - 1) {
        throw error;
      }
      await sleep(retryDelay(attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("API request failed");
}

/**
 * Single fast liveness check for the dashboard's wake-wait loop. Unlike
 * `renderFetch`, it does not retry internally: it times out in ~12s and lets
 * the browser poll again, so the page can keep showing a live "waking" timer
 * while Render boots (cold starts can take 50-60s).
 */
export async function probeApi(timeoutMs = 12000): Promise<{ ok: boolean; status: number }> {
  const token = apiToken();
  if (!token) {
    throw new NotConfiguredError(
      "API_TOKEN is not configured on the server. Set it with `wrangler secret put API_TOKEN`."
    );
  }
  try {
    const res = await fetch(apiBase() + "/health", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs)
    });
    await res.body?.cancel().catch(() => undefined);
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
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
    return Response.json({ error: error.message, waking: false }, { status: 503 });
  }
  const message = error instanceof Error ? error.message : "Unexpected error";
  if (/^API (502|503|504):/.test(message)) {
    return Response.json(
      {
        error:
          "The API is temporarily unavailable while the free Render service wakes up. Wait a few seconds and try Refresh data again.",
        detail: message,
        waking: true
      },
      { status: 503, headers: { "Retry-After": "10" } }
    );
  }
  return Response.json({ error: message }, { status: 502 });
}
