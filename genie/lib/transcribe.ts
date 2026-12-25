import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText } from "ai";
import { GENIE_MODEL, GROQ_TRANSCRIBE_MODEL } from "./config";

const FOOD_WORDS =
  "paneer tikka, paneer butter masala, kadai paneer, chilli paneer, veg biryani, chicken biryani, dum biryani, masala dosa, mysore masala dosa, idli sambar, medu vada, uttapam, pav bhaji, vada pav, misal pav, dabeli, pani puri, bhel puri, chole bhature, rajma chawal, dal makhani, dal tadka, butter naan, garlic naan, tandoori roti, thali, veg manchurian, hakka noodles, momos, butter chicken, gulab jamun, rasmalai, lassi, masala chai";

const HINGLISH_HINT = `Ek paneer tikka aur do butter naan, under 300, kam teekha. Haan, order kar do. Nahi, ruko. ${FOOD_WORDS}.`;

const GEMINI_INSTRUCTIONS = `Transcribe this voice message from a customer ordering food in India.
They may speak English, Hindi or a mix of both (Hinglish).
Write exactly what they said in Roman script: write Hindi words in Latin letters, like "ek paneer tikka aur do naan, kam teekha".
When a word sounds like one of these dishes, spell it this way: ${FOOD_WORDS}.
Write numbers and prices as digits ("under 300").
Do not answer, translate, summarise or add anything.
If there is no clear speech, reply with exactly: <empty>`;

const google = createGoogleGenerativeAI();

export async function transcribeWithGroq(audio: ArrayBuffer, apiKey: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/wav" }), "speech.wav");
  form.append("model", GROQ_TRANSCRIBE_MODEL);
  form.append("prompt", HINGLISH_HINT);
  form.append("temperature", "0");
  form.append("response_format", "json");
  const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!response.ok) throw new Error(`Groq transcription failed with ${response.status}`);
  const data = (await response.json()) as { text?: string };
  return (data.text ?? "").trim();
}

export async function transcribeWithGemini(audio: ArrayBuffer): Promise<string> {
  const { text } = await generateText({
    model: google(GENIE_MODEL),
    temperature: 0,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: GEMINI_INSTRUCTIONS },
          { type: "file", data: new Uint8Array(audio), mediaType: "audio/wav" },
        ],
      },
    ],
  });
  const cleaned = text.trim().replace(/^["']|["']$/g, "");
  return cleaned === "<empty>" ? "" : cleaned;
}

export async function transcribe(audio: ArrayBuffer): Promise<{ text: string; provider: "groq" | "gemini" }> {
  const groqKey = process.env.GROQ_API_KEY;
  const hasGemini = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  if (groqKey) {
    try {
      return { text: await transcribeWithGroq(audio, groqKey), provider: "groq" };
    } catch (error) {
      if (!hasGemini) throw error;
    }
  }
  if (!hasGemini) throw new Error("not-configured");
  return { text: await transcribeWithGemini(audio), provider: "gemini" };
}
