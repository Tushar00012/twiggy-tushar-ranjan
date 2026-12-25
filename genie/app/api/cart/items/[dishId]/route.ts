import { backendFetch, relay } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";

type Context = RouteContext<"/api/cart/items/[dishId]">;

async function forward(request: Request, ctx: Context, method: "PUT" | "DELETE", body?: unknown) {
  const token = await readToken(request);
  if (!token) return unauthorized();
  const { dishId } = await ctx.params;
  return relay(await backendFetch(`/api/cart/items/${encodeURIComponent(dishId)}`, { token, method, body }));
}

export async function PUT(request: Request, ctx: Context) {
  const { quantity } = (await request.json().catch(() => ({}))) as { quantity?: unknown };
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0 || quantity > 20) {
    return Response.json({ detail: "Quantity must be a whole number from 0 to 20" }, { status: 422 });
  }
  return forward(request, ctx, "PUT", { quantity });
}

export async function DELETE(request: Request, ctx: Context) {
  return forward(request, ctx, "DELETE");
}
