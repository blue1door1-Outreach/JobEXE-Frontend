import { jsonError, renderFetch } from "@/lib/render";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  const params = (await context.params) as { id?: string };
  const id = params?.id;
  if (!id) {
    return Response.json({ error: "Missing draft id." }, { status: 400 });
  }
  try {
    const res = await renderFetch(`/cv/${encodeURIComponent(id)}`);
    if (!res.ok) {
      let detail = `API ${res.status}`;
      try {
        const body = (await res.json()) as { detail?: string; error?: string };
        detail = body.detail ?? body.error ?? detail;
      } catch {
        // keep the status
      }
      return Response.json({ error: detail }, { status: res.status });
    }
    const headers = new Headers();
    headers.set("Content-Type", res.headers.get("content-type") ?? "application/octet-stream");
    headers.set(
      "Content-Disposition",
      res.headers.get("content-disposition") ?? `attachment; filename="${id}.docx"`
    );
    return new Response(res.body, { status: 200, headers });
  } catch (error) {
    return jsonError(error);
  }
}
