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

export async function fetchProfile(token: string): Promise<Profile | null> {
  const response = await backendFetch("/api/me/profile", { token });
  return response.ok ? ((await response.json()) as Profile) : null;
}

export async function relay(response: Response): Promise<Response> {
  const text = await response.text();
  return new Response(text || "{}", {
    status: response.status,
    headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
  });
}
