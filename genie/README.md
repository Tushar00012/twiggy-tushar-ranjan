# Twiggy Genie (web app)

A chat app that orders food through the Twiggy MCP server. The agent runs in `app/api/chat` (Next.js server). It connects to the backend's `/mcp` endpoint with the signed-in user's token, so the model can only use the 8 Twiggy tools.

## Run locally

```bash
cd genie
cp .env.example .env.local      # then put your Gemini key in GOOGLE_GENERATIVE_AI_API_KEY
npm install
npm run dev                     # http://localhost:3000
```

The backend must be running (see `../backend/README.md`). Point `BACKEND_URL` at it: local `http://127.0.0.1:8000`, or the Vercel URL.

| Variable | What it is |
|---|---|
| `BACKEND_URL` | FastAPI backend base URL (the MCP server is at `BACKEND_URL/mcp`) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini API key, server only, never sent to the browser |
| `GENIE_MODEL` | Model id, default `gemini-2.5-flash` |
| `GROQ_API_KEY` | Optional. Free key from console.groq.com for faster, more accurate voice input (Whisper Large v3 Turbo). Without it, voice uses Gemini |

## What you see

- **Chat** with streamed replies, plus every tool call as a collapsible row showing its input and result. Blocked calls are marked, with the reason.
- **Preview card** with items, total, ETA and address, and "Yes, place the order" / "Change something" buttons.
- **Live order tracker** fed by the backend's SSE stream (PLACED → … → DELIVERED).
- **Cart panel** with items, a safety check per item, subtotal, ETA and a budget bar.

## Voice ordering (Hinglish)

- **Speech in:** tap 🎤, speak, pause. The browser records clean 16 kHz WAV (noise suppression on), stops by itself after about 1.3 s of silence, and sends it to `POST /api/transcribe`. That route uses Groq Whisper when `GROQ_API_KEY` is set, otherwise Gemini, with a Hinglish and dish-name hint so you get "ek paneer tikka aur do naan" in Roman script.
- **Speech out:** replies to voice messages are read aloud by `POST /api/speak`, which tries in order:
  1. **Sarvam Bulbul** (`SARVAM_API_KEY`, free credits at dashboard.sarvam.ai): fluent Indian voice with native Hinglish. Hindi words are rewritten in Devanagari before speaking, for the most natural pronunciation. Voice: `SARVAM_SPEAKER` (default `shreya`).
  2. **Gemini TTS** (your Gemini key, small free quota): voice `GENIE_TTS_VOICE` (default `Sulafat`), trying several model names.
  3. **The browser's best installed voice**, if both fail or take over 9 s.

  If the natural voice fails, the reason is printed in the server terminal as `[speak] natural voice failed: …`. "Spoken replies" toggles reading aloud.
- **Safety:** Hinglish yeses ("haan, order kar do") count for placing an order; hedged ones ("haan par ek aur add karo") don't.

## Safety, in code (not just the prompt)

`lib/gate.ts` wraps the `place_order` tool before the model sees it:

| Rule | How |
|---|---|
| Never order in the same turn as the preview | `preview_order` sets a per-turn flag; `place_order` refuses while it is set |
| Only after a clear "yes" | The latest user message after the latest preview must be affirmative (yes / ok / haan / theek hai…). "yes but…" is rejected |
| Always the newest preview | The gate replaces the model's `confirmation_id` with the latest real one |
| Above ₹2,000, ask twice | Two separate yeses are needed, then `high_value_ack` is set by code |

The backend still checks everything again: diet, allergens, closed restaurants, confirmation id expiry and reuse, and the high-value flag.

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
npm test
```

`tests/gate.test.ts` checks the yes-gate and the tool views. `tests/agent.test.ts` drives the real agent against a running backend with a scripted model, so no API key is needed. It is skipped when the backend is not running.

## Deploy on Vercel

New project → same repo → **Root Directory `genie`** → add the three env vars (`BACKEND_URL=https://twiggy-backend-vercel-nine.vercel.app`). Then add the Genie URL to the backend's `CORS_ORIGINS`.
