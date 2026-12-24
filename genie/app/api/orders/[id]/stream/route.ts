import { backendFetch, relay } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";

export const maxDuration = 300;

export async function GET(request: Request, ctx: RouteContext<"/api/orders/[id]/stream">) {
  const token = await readToken(request);
  if (!token) return unauthorized();
  const { id } = await ctx.params;
  const upstream = await backendFetch(`/api/orders/${encodeURIComponent(id)}/stream`, { token, signal: request.signal });
  if (!upstream.ok || !upstream.body) return relay(upstream);
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
