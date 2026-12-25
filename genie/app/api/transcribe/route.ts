import { fetchProfile } from "@/lib/backend";
import { readToken, unauthorized } from "@/lib/session";
import { transcribe } from "@/lib/transcribe";

export const maxDuration = 30;

const MIN_BYTES = 8000;
const MAX_BYTES = 2_000_000;

export async function POST(request: Request) {
  const token = await readToken(request);
  if (!token || !(await fetchProfile(token))) return unauthorized();

  const audio = await request.arrayBuffer();
  if (audio.byteLength < MIN_BYTES) return Response.json({ text: "" });
  if (audio.byteLength > MAX_BYTES) return Response.json({ error: "That recording is too long. Keep it under 30 seconds" }, { status: 413 });

  try {
    return Response.json(await transcribe(audio));
  } catch (error) {
    if (error instanceof Error && error.message === "not-configured") {
      return Response.json({ error: "Voice input isn't set up: add GROQ_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY on the server" }, { status: 503 });
    }
    return Response.json({ error: "Couldn't understand that recording. Please try again" }, { status: 502 });
  }
}
