import { backendFetch, relay } from "@/lib/backend";

export async function POST(request: Request) {
  return relay(await backendFetch("/api/auth/check-email", { method: "POST", body: await request.json() }));
}
