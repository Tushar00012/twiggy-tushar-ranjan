import { backendFetch, relay } from "@/lib/backend";

export async function POST(request: Request) {
  return relay(await backendFetch("/api/auth/resend-code", { method: "POST", body: await request.json() }));
}
