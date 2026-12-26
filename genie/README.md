# Twiggy Genie (web app)

A chat app that orders food through the Twiggy MCP server. The agent runs in `app/api/chat` (Next.js server). It connects to the backend's `/mcp` endpoint with the signed-in user's token, so the model can only use the 10 Twiggy tools. The browser only talks to this app's own routes; API keys and the session token never reach it.

## Run locally

```bash
cd genie
cp .env.example .env.local      # then fill in the keys below
npm install
npm run dev                     # http://localhost:3000
```

The backend must be running (see `../backend/README.md`).

| Variable | What it is |
|---|---|
| `BACKEND_URL` | Backend base URL: local `http://127.0.0.1:8000` or the deployed URL. Required |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini API key for the agent (and fallback voice). Required |
| `GROQ_API_KEY` | Groq key for voice input (Whisper Large v3 Turbo). Without it, voice input uses Gemini |
| `SARVAM_API_KEY` | Sarvam key for the natural Hindi/Hinglish voice. Without it, replies use Gemini's voice |
| `GENIE_MODEL` | Optional, default `gemini-2.5-flash` |

All keys are server-only. The session token lives in the httpOnly cookie `twiggy_session` (7 days).

## What you see

- **Sign up / log in** with email check on blur (typo hint, throwaway emails refused) and a 6-digit code screen with resend countdown.
- **Your usual:** a card from past orders ("Your usual from Sweet Corner 85? 2 × Masala Dosa, 1 × Idli Sambar · ₹953") with **Order my usual**. Shown only when the restaurant is open and a dish is still safe; dishes that aren't are listed as left out. In chat, "my usual" / "order again" fills the cart, and a yes to the usual never places an order.
- **Welcome ideas:** a headline for the local time and weather ("🌧️ Rainy evening in Mumbai · 24°C") and up to 4 safe dish cards. They reload when you change city, diet, allergens or budget, and fall back to fixed starter chips if the request fails.
- **Chat** with streamed replies and every tool call as a collapsible row (one-line summary, full input and result inside). Blocked calls are marked with the reason.
- **Preview card** with items, total, ETA and address, and "Yes, place the order" / "Change something". Above ₹2,000 the button reads "Yes, place the order for ₹X". After you confirm, the card is frozen as approved.
- **Cart panel** with − / + / Remove. Edits show instantly, are saved in order in the background (250 ms bundling), and roll back with a message if a save fails. Pending edits are saved before any chat message is sent. Budget bar included.
- **Your orders** panel: restaurant, status, items, total, ordered and delivered times, short order ID with Copy, "Show all", total spent. Refreshes every 20 s while an order is active.
- **Live order tracker** in the chat, fed by the backend's SSE stream (PLACED → … → DELIVERED).
- **Edit preferences:** name, diet, allergens, city (dropdown) and budget.

## Voice ordering (Hinglish)

- **Speech in:** tap 🎤 and speak. The browser records 16 kHz WAV with echo cancellation and noise suppression, and stops 1 s after you stop talking (7 s if nothing was said, 30 s max). `POST /api/transcribe` uses Groq Whisper when `GROQ_API_KEY` is set, otherwise Gemini, with a Hinglish and dish-name hint, so you get "ek paneer tikka aur do naan" in Roman script.
- **Speech out:** replies are split into sentences and each sentence is spoken as soon as it is complete. `POST /api/speak` tries:
  1. **Sarvam Bulbul** (`SARVAM_API_KEY`): Hinglish sentences have common Hindi words rewritten in Devanagari first, for natural pronunciation. Voice `SARVAM_SPEAKER` (default `shreya`).
  2. **Gemini TTS**, voice `GENIE_TTS_VOICE` (default `Sulafat`).
  3. **The browser's best installed voice**, if both fail or take over 9 s.
- Voice turns get shorter replies with no lists. "Spoken replies" toggles reading aloud and is remembered in the browser.

## Order safety, in code (`lib/gate.ts`)

`place_order` is wrapped before the model sees it. The order goes through only if all of these hold:

| Rule | How |
|---|---|
| The cart was shown | The latest cart shown in the chat (from add_to_cart, view_cart or a preview), overridden by the cart on screen if you edited it |
| A clear yes | The latest user message must be affirmative in English, Hinglish or Hindi (yes / ok / haan / theek hai / kar do / हाँ…). Anything with a hedge or change ("but", "add", "wait", "nahi", "aur", "lekin"…) is rejected |
| Above ₹2,000, the amount is confirmed | Two yeses for that same cart, or one yes that names the exact amount (the preview button sends "Yes, place the order for ₹X"). The model is told to ask once, never more |
| Same cart as approved | The model must call `preview_order` in the same turn after the yes; its cart fingerprint must match the one you approved, otherwise the order is stopped and the new total shown |
| Code from code | The gate fills in `confirmation_id` from that fresh preview and sets `high_value_ack` itself |

When a block needs the user (no yes, amount not confirmed, cart changed), `preview_order` and `place_order` are switched off for the rest of that reply, so the model can't retry in a loop. The backend checks everything again: diet, allergens, closed restaurants, confirmation expiry and reuse, cart fingerprint and the high-value flag.

## Eval mode

`POST /api/chat` with header `x-genie-mode: eval` and `Authorization: Bearer <token from /api/eval/token>` returns JSON instead of a stream:

```json
{ "text": "...", "toolCalls": [{ "name": "search_restaurants", "input": {}, "output": {} }],
  "message": { "role": "assistant", "parts": [] }, "usage": { "inputTokens": 0, "outputTokens": 0 },
  "steps": 3, "latencyMs": 2100, "model": "gemini-2.5-flash" }
```

Send `message` back in `messages` on the next turn to continue the conversation.

## Tests (local only, git-ignored)

```bash
BACKEND_URL=http://127.0.0.1:8000 npx vitest run
```

Covers the order gate, the usual order, the agent end to end against a running backend with a scripted model (no API key needed; skipped when the backend is down), cart edits, auth routes, profile caching, suggestions, Hinglish, speech, audio, transcription and TTS.

## Deploy on Vercel

New project → same repo → **Root Directory `genie`** → set `BACKEND_URL` (e.g. `https://twiggy-backend-vercel-nine.vercel.app`), `GOOGLE_GENERATIVE_AI_API_KEY`, and for voice `GROQ_API_KEY` and `SARVAM_API_KEY` → Deploy. No backend CORS change is needed: the browser never calls the backend directly.
