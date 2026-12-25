import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { convertToModelMessages, generateText, stepCountIs, streamText, type UIMessage } from "ai";
import { createGenie } from "@/lib/agent";
import type { ConfirmedCart } from "@/lib/gate";
import { fetchProfile } from "@/lib/backend";
import { GENIE_MODEL, MAX_AGENT_STEPS } from "@/lib/config";
import { buildEvalReport } from "@/lib/evalReport";
import { systemPrompt } from "@/lib/prompt";
import { readToken, unauthorized } from "@/lib/session";

export const maxDuration = 60;

const google = createGoogleGenerativeAI();

function readConfirmedCart(value: unknown): ConfirmedCart | null {
  if (!value || typeof value !== "object") return null;
  const { fingerprint, total, needsHighValueAck } = value as Record<string, unknown>;
  if (typeof fingerprint !== "string" || fingerprint.length > 4000 || typeof total !== "number" || typeof needsHighValueAck !== "boolean") return null;
  return { fingerprint, total, needsHighValueAck };
}

export async function POST(request: Request) {
  const token = await readToken(request);
  if (!token) return unauthorized();
  const profile = await fetchProfile(token);
  if (!profile) return unauthorized();
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json({ error: "Genie is not configured: set GOOGLE_GENERATIVE_AI_API_KEY on the server." }, { status: 503 });
  }

  const body = (await request.json()) as { messages: UIMessage[]; voice?: unknown; cartEdited?: unknown; confirmedCart?: unknown };
  const { messages } = body;
  const voice = body.voice === true;
  const genie = await createGenie(token, messages, readConfirmedCart(body.confirmedCart));
  const settings = {
    model: google(GENIE_MODEL),
    system: systemPrompt(profile, voice, body.cartEdited === true),
    messages: await convertToModelMessages(messages),
    tools: genie.tools,
    prepareStep: genie.prepareStep,
    stopWhen: stepCountIs(MAX_AGENT_STEPS),
  };

  if (request.headers.get("x-genie-mode") === "eval") {
    const startedAt = Date.now();
    try {
      return Response.json(buildEvalReport(await generateText(settings), startedAt));
    } finally {
      await genie.close();
    }
  }

  const result = streamText({
    ...settings,
    onFinish: () => genie.close(),
    onError: () => genie.close(),
  });
  return result.toUIMessageStreamResponse({
    onError: (error) => (error instanceof Error ? error.message.slice(0, 200) : "Genie hit a problem. Please try again."),
  });
}
