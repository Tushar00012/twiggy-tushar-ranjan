import { fetchProfile } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";

export async function GET(request: Request) {
  const token = await readToken(request);
  const profile = token ? await fetchProfile(token) : null;
  return profile ? Response.json({ profile }) : unauthorized();
}
