"use client";

import { forwardRef, useState, type FormEvent } from "react";
import type { Profile } from "@/lib/types";
import PreferenceFields, { type Preferences } from "./PreferenceFields";

type Props = { profile: Profile; onSaved: (profile: Profile) => void };

function fromProfile(profile: Profile): Preferences {
  return { diet: profile.diet, allergens: profile.allergens, city: profile.city, budget: profile.budget };
}

function errorText(body: { detail?: string | { msg?: string }[] }): string {
  if (typeof body.detail === "string") return body.detail;
  if (Array.isArray(body.detail) && body.detail[0]?.msg) return body.detail[0].msg;
  return "We couldn't save your preferences. Please try again";
}

const PreferencesDialog = forwardRef<HTMLDialogElement, Props>(function PreferencesDialog({ profile, onSaved }, ref) {
  const [draft, setDraft] = useState<Preferences>(() => fromProfile(profile));
  const [name, setName] = useState(profile.name ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (ref && typeof ref !== "function") ref.current?.close();
  };

  const reset = () => {
    setDraft(fromProfile(profile));
    setName(profile.name ?? "");
    setError("");
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, ...(name.trim() ? { name: name.trim() } : {}) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(errorText(data));
        return;
      }
      onSaved(data.profile as Profile);
      close();
    } catch {
      setError("Twiggy can't be reached right now. Check your connection and try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="preferences-title"
      onClose={reset}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-3xl bg-white p-0 shadow-2xl backdrop:bg-black/40 sm:m-auto sm:max-h-[88dvh] sm:max-w-lg sm:rounded-3xl"
    >
      <form onSubmit={save} className="flex max-h-[92dvh] flex-col sm:max-h-[88dvh]">
        <div className="border-b border-slate-100 px-6 pb-4 pt-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="preferences-title" className="text-xl font-bold tracking-tight text-slate-900">
              Your preferences
            </h2>
            <button
              type="button"
              onClick={close}
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
            >
              Close
            </button>
          </div>
          <p className="mt-1 text-sm text-slate-600">Genie uses these from your next message. Your cart is checked again before any order.</p>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <label htmlFor="preferences-name" className="mb-1.5 flex items-baseline justify-between text-sm font-medium text-slate-800">
              Your name
              <span className="text-xs font-normal text-slate-500">Optional</span>
            </label>
            <input
              id="preferences-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              className="h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-[15px] text-slate-900 outline-none focus:border-[#1E7B34] focus:ring-4 focus:ring-[#1E7B34]/15"
            />
          </div>
          <PreferenceFields value={draft} onChange={setDraft} idPrefix="preferences" />
        </div>

        <div className="border-t border-slate-100 px-6 py-4">
          <div role="alert" aria-live="assertive">
            {error && <p className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={close}
              className="h-11 rounded-xl border border-slate-300 px-5 text-[15px] font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`h-11 flex-1 rounded-xl bg-[#1E7B34] text-[15px] font-semibold text-white hover:bg-[#17652A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34] ${busy ? "cursor-wait opacity-80" : ""}`}
            >
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
});

export default PreferencesDialog;
