export const BACKEND_URL = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
export const GENIE_MODEL = process.env.GENIE_MODEL ?? "gemini-2.5-flash";
export const SESSION_COOKIE = "twiggy_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const MAX_AGENT_STEPS = 8;
export const HIGH_VALUE_LIMIT = 2000;
