import { fetchProfile } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";
import { synthesizeSpeech } from "@/lib/tts";

export const maxDuration = 30;

const MAX_CHARACTERS = 700;

export async function POST(request: Request) {
  const token = await readToken(request);
  if (!token || !(await fetchProfile(token))) return unauthorized();

  const { text } = (await request.json().catch(() => ({}))) as { text?: unknown };
  const spoken = typeof text === "string" ? text.trim().slice(0, MAX_CHARACTERS) : "";
  if (!spoken) return Response.json({ error: "Nothing to say" }, { status: 400 });

  try {
    const { audio, mediaType, provider } = await synthesizeSpeech(spoken);
    return new Response(new Uint8Array(audio), { headers: { "Content-Type": mediaType, "Cache-Control": "no-store", "X-Voice-Provider": provider } });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const notConfigured = reason === "not-configured";
    if (!notConfigured) console.error(`[speak] natural voice failed: ${reason}`);
    return Response.json(
      {
        error: notConfigured ? "Natural voice isn't set up: add SARVAM_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY on the server" : "Couldn't create the voice reply",
        ...(process.env.NODE_ENV !== "production" && !notConfigured ? { detail: reason } : {}),
      },
      { status: notConfigured ? 503 : 502 }
    );
  }
}
