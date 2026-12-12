import Dashboard from "@/components/dashboard";
import { renderJson } from "@/lib/render";
import type { Stats } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Server-render the small stats payload for a fast first paint, but never block
 * the page for long: the free Render service can sleep and take 30-60s to wake.
 * If it is slow, we render immediately and the client refreshes in place.
 */
async function statsWithTimeout(): Promise<Stats | null> {
  try {
    return await Promise.race([
      renderJson<Stats>("/stats"),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
    ]);
  } catch {
    return null;
  }
}

export default async function Page() {
  const stats = await statsWithTimeout();
  return (
    <Dashboard initialStats={stats} initialMatches={[]} initialDrafts={[]} initialError={null} />
  );
}
