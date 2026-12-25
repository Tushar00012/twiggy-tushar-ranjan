import { BACKEND_URL } from "./config";
import type { Profile } from "./types";

type BackendInit = { token?: string | null; method?: string; body?: unknown; signal?: AbortSignal };

export async function backendFetch(path: string, { token, method = "GET", body, signal }: BackendInit = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${BACKEND_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });
}

const PROFILE_TTL_MS = 60_000;
const profiles = new Map<string, { profile: Profile; expires: number }>();

export function rememberProfile(token: string, profile: Profile): void {
  if (profiles.size > 500) {
    const now = Date.now();
    for (const [key, entry] of profiles) if (entry.expires < now) profiles.delete(key);
  }
  profiles.set(token, { profile, expires: Date.now() + PROFILE_TTL_MS });
}

export function forgetProfile(token: string): void {
  profiles.delete(token);
}

export async function fetchProfile(token: string): Promise<Profile | null> {
  const cached = profiles.get(token);
  if (cached && cached.expires > Date.now()) return cached.profile;
  const response = await backendFetch("/api/me/profile", { token });
  if (!response.ok) {
    forgetProfile(token);
    return null;
  }
  const profile = (await response.json()) as Profile;
  rememberProfile(token, profile);
  return profile;
}

export async function relay(response: Response): Promise<Response> {
  const text = await response.text();
  return new Response(text || "{}", {
    status: response.status,
    headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
  });
}
