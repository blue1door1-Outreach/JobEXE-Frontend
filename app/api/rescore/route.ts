import { jsonError, renderJson } from "@/lib/render";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  try {
    return Response.json(
      await renderJson("/rescore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {})
      })
    );
  } catch (error) {
    return jsonError(error);
  }
}
