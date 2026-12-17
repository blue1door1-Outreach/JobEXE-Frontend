import { jsonError, renderJson } from "@/lib/render";
import type { CompanySummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await renderJson<CompanySummary[]>("/companies"));
  } catch (error) {
    return jsonError(error);
  }
}