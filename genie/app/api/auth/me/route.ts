import { backendFetch, fetchProfile, relay } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";

export async function GET(request: Request) {
  const token = await readToken(request);
  const profile = token ? await fetchProfile(token) : null;
  return profile ? Response.json({ profile }) : unauthorized();
}

export async function PUT(request: Request) {
  const token = await readToken(request);
  if (!token) return unauthorized();
  const response = await backendFetch("/api/me/profile", { token, method: "PUT", body: await request.json() });
  if (!response.ok) return relay(response);
  return Response.json({ profile: await response.json() });
}
