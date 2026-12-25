import { forgetAgent } from "@/lib/agent";
import { forgetProfile } from "@/lib/backend";
import { clearToken, readToken } from "@/lib/session";

export async function POST(request: Request) {
  const token = await readToken(request);
  if (token) {
    forgetProfile(token);
    forgetAgent(token);
  }
  await clearToken();
  return Response.json({ ok: true });
}
