import { jsonError, probeApi } from "@/lib/render";

export const dynamic = "force-dynamic";

/**
 * Lightweight liveness probe for the dashboard. The Render free service sleeps
 * when idle; the browser polls this route (which returns quickly with 503 while
 * the API wakes) and automatically loads data once it answers 200.
 */
export async function GET() {
  try {
    const result = await probeApi();
    if (result.ok) {
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json(
      { ok: false, waking: true, status: result.status },
      { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "3" } }
    );
  } catch (error) {
    return jsonError(error);
  }
}
