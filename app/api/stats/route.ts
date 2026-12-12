import { jsonError, renderJson } from "@/lib/render";
import type { Stats } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await renderJson<Stats>("/stats"));
  } catch (error) {
    return jsonError(error);
  }
}
