"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Profile } from "@/lib/types";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

type Props = {
  email: string;
  notice: string;
  onVerified: (profile: Profile) => void;
  onChangeEmail: () => void;
};

type ApiBody = { error?: string; message?: string; details?: { retry_after?: number }; profile?: Profile };

export default function VerifyEmail({ email, notice, onVerified, onChangeEmail }: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState(notice);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function verify(value: string) {
    if (busy || value.length !== CODE_LENGTH) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: value }),
      });
      const data = (await response.json().catch(() => ({}))) as ApiBody;
      if (response.ok && data.profile) {
        onVerified(data.profile);
        return;
      }
      setError(data.message ?? "That code didn't work. Try again");
      setCode("");
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch {
      setError("Twiggy can't be reached right now. Check your connection and try again");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (wait > 0) return;
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/auth/resend-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => ({}))) as ApiBody;
      if (response.ok) {
        setStatus(`We sent a new code to ${email}`);
        setCode("");
        setWait(RESEND_SECONDS);
        inputRef.current?.focus();
      } else {
        setError(data.message ?? "We couldn't send a new code. Try again in a minute");
        if (data.details?.retry_after) setWait(data.details.retry_after);
      }
    } catch {
      setError("Twiggy can't be reached right now. Check your connection and try again");
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (code.length !== CODE_LENGTH) {
      setError("Enter the 6-digit code from the email");
      inputRef.current?.focus();
      return;
    }
    void verify(code);
  }

  return (
    <div>
      <div aria-hidden className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F3E7] text-3xl">
        ✉️
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Check your email</h1>
      <p className="mt-1 text-[15px] text-slate-600">
        Enter the 6-digit code we sent to <span className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{email}</span>. It expires in 10
        minutes.
      </p>

      <form noValidate onSubmit={submit} className="mt-6 space-y-5" aria-busy={busy}>
        <div>
          <label htmlFor="code" className="mb-1.5 block text-sm font-medium text-slate-800">
            Verification code
          </label>
          <input
            ref={inputRef}
            id="code"
            value={code}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
              setCode(digits);
              setError("");
              if (digits.length === CODE_LENGTH) void verify(digits);
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH + 2}
            placeholder="••••••"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "code-error" : "code-hint"}
            className={`h-14 w-full rounded-xl border bg-white px-4 text-center text-2xl font-bold tracking-[0.5em] text-slate-900 outline-none transition placeholder:tracking-[0.5em] placeholder:text-slate-300 focus:ring-4 ${
              error ? "border-rose-400 focus:ring-rose-100" : "border-slate-300 focus:border-[#1E7B34] focus:ring-[#1E7B34]/15"
            }`}
          />
          {error ? (
            <p id="code-error" role="alert" className="mt-1.5 text-sm text-rose-700">
              {error}
            </p>
          ) : (
            <p id="code-hint" className="mt-1.5 text-sm text-slate-500">
              Can&apos;t find it? Check your spam or Promotions folder
            </p>
          )}
        </div>

        <p aria-live="polite" className="text-sm text-[#1B5E2B] empty:hidden">
          {status}
        </p>

        <button
          type="submit"
          className={`h-12 w-full rounded-xl bg-[#1E7B34] text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#17652A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34] ${
            busy ? "cursor-wait opacity-80" : ""
          }`}
        >
          {busy ? "Checking code…" : "Verify and continue"}
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button
            type="button"
            onClick={() => void resend()}
            disabled={wait > 0}
            className="rounded-lg px-2 py-1.5 font-semibold text-[#1E7B34] hover:bg-[#1E7B34]/10 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
          >
            {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
          </button>
          <button
            type="button"
            onClick={onChangeEmail}
            className="rounded-lg px-2 py-1.5 font-medium text-slate-600 hover:bg-black/5 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
          >
            Use a different email
          </button>
        </div>
      </form>
    </div>
  );
}
