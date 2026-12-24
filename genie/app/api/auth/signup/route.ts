import { backendFetch, relay } from "@/lib/backend";
import { storeToken } from "@/lib/session";

export async function POST(request: Request) {
  const response = await backendFetch("/api/auth/signup", { method: "POST", body: await request.json() });
  if (!response.ok) return relay(response);
  const { token, profile } = await response.json();
  await storeToken(token);
  return Response.json({ profile }, { status: 201 });
}
