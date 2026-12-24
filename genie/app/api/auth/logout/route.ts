import { clearToken } from "@/lib/session";

export async function POST() {
  await clearToken();
  return Response.json({ ok: true });
}
