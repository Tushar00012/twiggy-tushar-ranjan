"use client";

import Image from "next/image";
import { useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import type { Profile } from "@/lib/types";
import mascot from "@/public/twiggy-genie.webp";
import PreferenceFields, { type Preferences } from "./PreferenceFields";
import VerifyEmail from "./VerifyEmail";

const PERKS = ["Only dishes safe for your diet and allergies", "Always asks before it places an order", "Live tracking right to your door"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Mode = "login" | "signup";
type Errors = Partial<Record<"email" | "password", string>>;
type ApiError = { detail?: string | { msg?: string }[]; message?: string; error?: string; details?: { email?: string; code_sent?: boolean; suggestion?: string } };
type EmailCheck = { ok: boolean; reason?: string | null; message?: string | null; suggestion?: string | null };
type Pending = { email: string; notice: string };

function errorMessage(body: ApiError, fallback: string): string {
  if (typeof body.detail === "string") return body.detail;
  if (Array.isArray(body.detail) && body.detail[0]?.msg) return body.detail[0].msg;
  return body.message ?? fallback;
}

type TextFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  trailing?: ReactNode;
  onBlur?: () => void;
  extra?: ReactNode;
};

function TextField({ id, label, value, onChange, type = "text", autoComplete, hint, error, optional, inputRef, trailing, onBlur, extra }: TextFieldProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-sm font-medium text-slate-800">
        {label}
        {optional && <span className="text-xs font-normal text-slate-500">Optional</span>}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type={type}
          value={value}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`h-12 w-full rounded-xl border bg-white px-4 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-4 ${
            trailing ? "pr-20" : ""
          } ${error ? "border-rose-400 focus:ring-rose-100" : "border-slate-300 focus:border-[#1E7B34] focus:ring-[#1E7B34]/15"}`}
        />
        {trailing}
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-rose-700">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-sm text-slate-500">
            {hint}
          </p>
        )
      )}
      {extra}
    </div>
  );
}

export default function AuthForm({ onAuthed }: { onAuthed: (profile: Profile) => void }) {
  const [mode, setMode] = useState<Mode>("login");
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const checkedRef = useRef<{ email: string; result: EmailCheck } | null>(null);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const isSignup = mode === "signup";

  function focusHeading() {
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  function switchMode(next: Mode) {
    setMode(next);
    setStep(1);
    setPending(null);
    setSuggestion(null);
    setErrors({});
    setFormError("");
    focusHeading();
  }

  function goToStep(next: 1 | 2) {
    setStep(next);
    setFormError("");
    focusHeading();
  }

  function clearError(field: keyof Errors) {
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function checkEmail(value: string): Promise<EmailCheck> {
    const trimmed = value.trim().toLowerCase();
    if (checkedRef.current?.email === trimmed) return checkedRef.current.result;
    try {
      const response = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      if (!response.ok) return { ok: true };
      const result = (await response.json()) as EmailCheck;
      checkedRef.current = { email: trimmed, result };
      return result;
    } catch {
      return { ok: true };
    }
  }

  async function reviewEmail(value: string): Promise<boolean> {
    if (!isSignup || !EMAIL_PATTERN.test(value.trim())) return true;
    const result = await checkEmail(value);
    if (value !== emailRef.current?.value) return true;
    setSuggestion(result.suggestion ?? null);
    if (!result.ok) {
      setErrors((current) => ({ ...current, email: result.message ?? "Enter an email address you can receive mail at" }));
      return false;
    }
    return true;
  }

  function applySuggestion() {
    if (!suggestion) return;
    setEmail(suggestion);
    setSuggestion(null);
    clearError("email");
    emailRef.current?.focus();
  }

  function validateAccount(): boolean {
    const next: Errors = {};
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) next.email = trimmed ? "Enter an email like name@example.com" : "Enter your email";
    if (isSignup && password.length < 8) next.password = password ? "Use at least 8 characters" : "Create a password";
    if (!isSignup && !password) next.password = "Enter your password";
    setErrors(next);
    if (next.email) emailRef.current?.focus();
    else if (next.password) passwordRef.current?.focus();
    return !next.email && !next.password;
  }

  async function send() {
    setBusy(true);
    setFormError("");
    const body = isSignup
      ? { email: email.trim(), password, name: name.trim() || null, ...preferences }
      : { email: email.trim(), password };
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as ApiError & { profile?: Profile; status?: string; email?: string };
      if (response.status === 202 && data.status === "verification_required") {
        setPending({ email: data.email ?? email.trim(), notice: "" });
        return;
      }
      if (response.status === 403 && data.error === "email_not_verified") {
        setPending({
          email: data.details?.email ?? email.trim(),
          notice: data.details?.code_sent ? "Your email isn't verified yet, so we've sent you a new code" : "Your email isn't verified yet. Use the code we sent you",
        });
        return;
      }
      if (!response.ok) {
        const message = errorMessage(data, isSignup ? "We couldn't create your account. Please try again" : "We couldn't log you in. Please try again");
        if (isSignup && /email/i.test(message)) {
          setStep(1);
          setErrors({ email: message });
          setSuggestion(data.details?.suggestion ?? null);
          requestAnimationFrame(() => emailRef.current?.focus());
        } else {
          setFormError(message);
        }
        return;
      }
      onAuthed(data.profile as Profile);
    } catch {
      setFormError("Twiggy can't be reached right now. Check your connection and try again");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (isSignup && step === 2) {
      void send();
      return;
    }
    if (!validateAccount()) return;
    if (!isSignup) {
      void send();
      return;
    }
    setBusy(true);
    const emailOk = await reviewEmail(email);
    setBusy(false);
    if (!emailOk) {
      emailRef.current?.focus();
      return;
    }
    goToStep(2);
  }

  const heading = !isSignup ? "Welcome back" : step === 1 ? "Create your account" : "What should Genie know?";
  const subheading = !isSignup
    ? "Log in and tell Genie what you're craving."
    : step === 1
      ? "Step 1 of 2 · takes under a minute"
      : "Step 2 of 2 · Genie uses this to keep every suggestion safe for you";
  const primaryLabel = busy
    ? isSignup
      ? "Creating account…"
      : "Logging in…"
    : !isSignup
      ? "Log in"
      : step === 1
        ? "Continue"
        : "Create account";
  const busyLabel = isSignup && step === 1 ? "Checking email…" : primaryLabel;
  const tagline = (
    <>
      Wish for food. <span className="text-[#C2560C]">Genie brings it.</span>
    </>
  );

  return (
    <main className="min-h-screen bg-[#FEF8EC] lg:grid lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col items-center justify-center overflow-hidden px-12 py-10 lg:flex">
        <div aria-hidden className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#F7A541]/15 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-[#1E7B34]/10 blur-3xl" />
        <Image
          src={mascot}
          alt="Twiggy Genie holding a delivery bag and a bowl of biryani"
          priority
          className="relative h-auto w-[min(420px,72%)]"
        />
        <div className="relative mt-2 max-w-md text-center">
          <p className="text-3xl font-extrabold leading-tight tracking-tight text-[#1B5E2B]">{tagline}</p>
          <ul className="mx-auto mt-6 w-fit space-y-2.5 text-left text-[15px] text-slate-700">
            {PERKS.map((perk) => (
              <li key={perk} className="flex items-center gap-3">
                <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1E7B34] text-xs font-bold text-white">
                  ✓
                </span>
                {perk}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-4 py-8 sm:px-8 lg:bg-white/60">
        <div className="w-full max-w-md">
          <div className="mb-5 flex flex-col items-center text-center lg:hidden">
            <Image src={mascot} alt="Twiggy Genie" priority className="h-36 w-36" />
            <p className="-mt-1 text-lg font-extrabold text-[#1B5E2B]">{tagline}</p>
          </div>

          <div className="rounded-3xl bg-white p-6 shadow-[0_20px_60px_-20px_rgba(27,94,43,0.25)] ring-1 ring-black/5 sm:p-8">
            {pending ? (
              <VerifyEmail
                key={pending.email}
                email={pending.email}
                notice={pending.notice}
                onVerified={onAuthed}
                onChangeEmail={() => {
                  setPending(null);
                  setStep(1);
                  setPassword("");
                  focusHeading();
                  requestAnimationFrame(() => emailRef.current?.focus());
                }}
              />
            ) : (
            <>
            {isSignup && (
              <div className="mb-5 flex gap-1.5" aria-hidden>
                {[1, 2].map((dot) => (
                  <span key={dot} className={`h-1.5 flex-1 rounded-full ${step >= dot ? "bg-[#1E7B34]" : "bg-slate-200"}`} />
                ))}
              </div>
            )}
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight text-slate-900 outline-none">
              {heading}
            </h1>
            <p className="mt-1 text-[15px] text-slate-600">{subheading}</p>

            <form noValidate onSubmit={submit} className="mt-6 space-y-5" aria-busy={busy}>
              {(!isSignup || step === 1) && (
                <>
                  {isSignup && <TextField id="name" label="Your name" value={name} onChange={setName} autoComplete="name" optional />}
                  <TextField
                    id="email"
                    label="Email"
                    type="email"
                    value={email}
                    onChange={(value) => {
                      setEmail(value);
                      clearError("email");
                    }}
                    autoComplete="email"
                    error={errors.email}
                    inputRef={emailRef}
                    onBlur={() => void reviewEmail(email)}
                    hint={isSignup ? "We'll send a code to check it's yours" : undefined}
                    extra={
                      isSignup &&
                      suggestion &&
                      suggestion !== email.trim().toLowerCase() && (
                        <p className="mt-1.5 text-sm text-slate-700">
                          Did you mean{" "}
                          <button
                            type="button"
                            onClick={applySuggestion}
                            className="font-semibold text-[#1E7B34] underline underline-offset-2 hover:text-[#17652A] focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
                          >
                            {suggestion}
                          </button>
                          ?
                        </p>
                      )
                    }
                  />
                  <TextField
                    id="password"
                    label="Password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(value) => {
                      setPassword(value);
                      clearError("password");
                    }}
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    hint={isSignup ? "At least 8 characters" : undefined}
                    error={errors.password}
                    inputRef={passwordRef}
                    trailing={
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-pressed={showPassword}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute inset-y-1.5 right-1.5 rounded-lg px-3 text-sm font-medium text-[#1E7B34] hover:bg-[#1E7B34]/10 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    }
                  />
                </>
              )}

              {isSignup && step === 2 && <PreferenceFields value={preferences} onChange={setPreferences} idPrefix="signup" />}

              <div role="alert" aria-live="assertive">
                {formError && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{formError}</p>}
              </div>

              <div className="flex gap-3">
                {isSignup && step === 2 && (
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="h-12 rounded-xl border border-slate-300 px-5 text-[15px] font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
                  >
                    Back
                  </button>
                )}
                <button
                  type="submit"
                  className={`h-12 flex-1 rounded-xl bg-[#1E7B34] text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#17652A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34] ${
                    busy ? "cursor-wait opacity-80" : ""
                  }`}
                >
                  {busy ? busyLabel : primaryLabel}
                </button>
              </div>
            </form>
            </>
            )}
          </div>

          <p className="mt-6 text-center text-[15px] text-slate-600">
            {isSignup ? "Already have an account?" : "New to Twiggy?"}{" "}
            <button
              type="button"
              onClick={() => switchMode(isSignup ? "login" : "signup")}
              className="font-semibold text-[#1E7B34] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
            >
              {isSignup ? "Log in" : "Create an account"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
