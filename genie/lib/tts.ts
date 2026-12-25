import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateSpeech, generateText } from "ai";
import { GENIE_MODEL, GENIE_TTS_MODEL, GENIE_TTS_VOICE, SARVAM_SPEAKER, SARVAM_TTS_MODEL } from "./config";

export const SPEAKING_STYLE =
  "Speak like a friendly, warm young person from India helping a friend order food. Natural, conversational Indian English and Hinglish, relaxed pace, gentle smile in the voice, clear and easy to follow. Not like an announcer or a robot.";

const GEMINI_TTS_MODELS = [GENIE_TTS_MODEL, "gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"].filter(
  (model, index, all) => all.indexOf(model) === index
);

const HINGLISH_MARKERS =
  /\b(aap|aapke|aapko|aapka|liye|hai|hain|mil|gaya|gayi|kar|karo|karu|karoon|doon|dun|kya|nahi|haan|ji|ek|teen|char|mein|ke|ki|ka|wala|wali|chahiye|bhi|abhi|thoda|zyada|accha|theek|bataiye|daal|lijiye)\b/i;

const DEVANAGARI_INSTRUCTIONS = `Rewrite this Hinglish sentence for an Indian text-to-speech voice.
Write the Hindi words in Devanagari script. Keep English words, dish names, restaurant names and numbers exactly as they are in Latin script.
Do not translate, add or remove anything. Reply with only the rewritten text.`;

export type SpeechProvider = "sarvam" | "gemini";
export type SpeechResult = { audio: Uint8Array; mediaType: string; provider: SpeechProvider };

const google = createGoogleGenerativeAI();

export function looksHinglish(text: string): boolean {
  return HINGLISH_MARKERS.test(text) || /[\u0900-\u097F]/.test(text);
}

async function toDevanagariHinglish(text: string): Promise<string> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY || /[\u0900-\u097F]/.test(text)) return text;
  try {
    const { text: rewritten } = await generateText({
      model: google(GENIE_MODEL),
      temperature: 0,
      maxOutputTokens: 400,
      abortSignal: AbortSignal.timeout(3500),
      system: DEVANAGARI_INSTRUCTIONS,
      prompt: text,
    });
    const cleaned = rewritten.trim();
    return cleaned && cleaned.length < text.length * 2.5 ? cleaned : text;
  } catch {
    return text;
  }
}

async function speakWithSarvam(text: string, apiKey: string): Promise<SpeechResult> {
  const hinglish = looksHinglish(text);
  const spoken = hinglish ? await toDevanagariHinglish(text) : text;
  const response = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: spoken,
      language_code: hinglish ? "hi-IN" : "en-IN",
      model: SARVAM_TTS_MODEL,
      speaker: SARVAM_SPEAKER,
      pace: 1.05,
      loudness: 1.4,
      speech_sample_rate: 24000,
      enable_preprocessing: true,
    }),
  });
  if (!response.ok) throw new Error(`Sarvam ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const data = (await response.json()) as { audios?: string[] };
  const encoded = data.audios?.[0];
  if (!encoded) throw new Error("Sarvam returned no audio");
  return { audio: new Uint8Array(Buffer.from(encoded, "base64")), mediaType: "audio/wav", provider: "sarvam" };
}

async function speakWithGemini(text: string): Promise<SpeechResult> {
  const failures: string[] = [];
  for (const modelId of GEMINI_TTS_MODELS) {
    try {
      const { audio } = await generateSpeech({
        model: google.speech(modelId),
        text,
        voice: GENIE_TTS_VOICE,
        instructions: SPEAKING_STYLE,
        providerOptions: { google: { speechMetadata: { style: SPEAKING_STYLE } } },
      });
      return { audio: audio.uint8Array, mediaType: audio.mediaType || "audio/wav", provider: "gemini" };
    } catch (error) {
      failures.push(`${modelId}: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
    }
  }
  throw new Error(`Gemini TTS failed. ${failures.join(" | ")}`);
}

export async function synthesizeSpeech(text: string): Promise<SpeechResult> {
  const sarvamKey = process.env.SARVAM_API_KEY;
  const hasGemini = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  if (!sarvamKey && !hasGemini) throw new Error("not-configured");
  const failures: string[] = [];
  if (sarvamKey) {
    try {
      return await speakWithSarvam(text, sarvamKey);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (hasGemini) {
    try {
      return await speakWithGemini(text);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(failures.join(" || "));
}
