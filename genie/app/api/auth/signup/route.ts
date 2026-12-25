import { backendFetch, relay } from "@/lib/backend";
import { storeToken } from "@/lib/session";

export async function POST(request: Request) {
  const response = await backendFetch("/api/auth/signup", { method: "POST", body: await request.json() });
  if (!response.ok) return relay(response);
  const data = await response.json();
  if (!data.token) return Response.json(data, { status: response.status });
  await storeToken(data.token);
  return Response.json({ profile: data.profile }, { status: 201 });
}
