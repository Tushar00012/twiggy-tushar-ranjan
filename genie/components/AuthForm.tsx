"use client";

import { useState, type FormEvent } from "react";
import type { Profile } from "@/lib/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
const DIETS = [
  { value: "veg", label: "Vegetarian" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-veg" },
];

type ApiError = { detail?: string | { msg?: string }[]; message?: string };

function errorMessage(body: ApiError, fallback: string): string {
  if (typeof body.detail === "string") return body.detail;
  if (Array.isArray(body.detail) && body.detail[0]?.msg) return body.detail[0].msg;
  return body.message ?? fallback;
}

export default function AuthForm({ onAuthed }: { onAuthed: (profile: Profile) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const toggleAllergen = (value: string) =>
    setAllergens((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = mode === "login" ? { email, password } : { email, password, name: name || null, diet, allergens, city, budget };
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(errorMessage(data, "Something went wrong"));
        return;
      }
      onAuthed(data.profile as Profile);
    } catch {
      setError("Could not reach Twiggy. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-orange-50 to-white p-4">
      <form onSubmit={submit} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Twiggy <span className="text-orange-500">Genie</span>
          </h1>
          <p className="text-sm text-slate-500">Order food by just asking.</p>
        </div>
        <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium">
          {(["login", "signup"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setMode(value)}
              className={`rounded-md py-1.5 ${mode === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
            >
              {value === "login" ? "Log in" : "Sign up"}
            </button>
          ))}
        </div>
        <input className={field} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input
          className={field}
          type="password"
          placeholder="Password (8+ characters)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />
        {mode === "signup" && (
          <>
            <input className={field} placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <select className={field} value={diet} onChange={(e) => setDiet(e.target.value)} aria-label="Diet">
                {DIETS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <select className={field} value={city} onChange={(e) => setCity(e.target.value)} aria-label="City">
                {CITIES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-500">Allergies</div>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    className={`rounded-full border px-3 py-1 text-xs ${
                      allergens.includes(item) ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600"
                    }`}
                  >
                    {item.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-xs font-medium text-slate-500">
              Default budget (₹)
              <input className={`${field} mt-1`} type="number" min={0} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
            </label>
          </>
        )}
        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60">
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
        </button>
      </form>
    </main>
  );
}
