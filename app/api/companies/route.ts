import { jsonError, renderJson } from "@/lib/render";
import type { CompanySummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const src = new URL(request.url).searchParams;
  const out = new URLSearchParams();
  const hiring = src.get("hiring");
  const status = src.get("status");
  const area = src.get("area");
  if (hiring) out.set("hiring", hiring);
  if (status) out.set("status", status);
  if (area) out.set("area", area);
  const path = out.toString() ? `/companies?${out.toString()}` : "/companies";
  try {
    return Response.json(await renderJson<CompanySummary[]>(path));
  } catch (error) {
    return jsonError(error);
  }
}