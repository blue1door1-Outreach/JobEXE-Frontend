import { jsonError, renderJson } from "@/lib/render";
import type { Match } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const src = new URL(request.url).searchParams;
  const out = new URLSearchParams();
  const verdict = src.get("verdict");
  const minScore = src.get("min_score");
  if (verdict) out.set("verdict", verdict);
  if (minScore) out.set("min_score", minScore);
  out.set("limit", src.get("limit") ?? "500");
  try {
    return Response.json(await renderJson<Match[]>(`/matches?${out.toString()}`));
  } catch (error) {
    return jsonError(error);
  }
}
