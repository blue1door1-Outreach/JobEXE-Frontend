import { jsonError, renderJson } from "@/lib/render";
import type { Draft } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const status = new URL(request.url).searchParams.get("status");
  const path = status ? `/drafts?status=${encodeURIComponent(status)}` : "/drafts";
  try {
    return Response.json(await renderJson<Draft[]>(path));
  } catch (error) {
    return jsonError(error);
  }
}
