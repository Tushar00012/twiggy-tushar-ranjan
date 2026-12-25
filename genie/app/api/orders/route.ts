import { backendFetch, relay } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";

export async function GET(request: Request) {
  const token = await readToken(request);
  if (!token) return unauthorized();
  return relay(await backendFetch("/api/orders?limit=20", { token }));
}
