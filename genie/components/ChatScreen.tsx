"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { DIET_LABEL, rupees } from "@/lib/format";
import { latestCart, orderFrom, previewFrom } from "@/lib/toolView";
import type { Cart, Profile } from "@/lib/types";
import CartPanel from "./CartPanel";
import Markdown from "./Markdown";
import OrderTracker from "./OrderTracker";
import PreviewCard from "./PreviewCard";
import ToolCallRow from "./ToolCallRow";

const SUGGESTIONS = [
  "Something spicy under ₹300 that arrives in 30 minutes",
  "A light lunch",
  "Biryani for two",
  "Something nice",
];

function readableError(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    return parsed.error ?? error.message;
  } catch {
    return error.message || "please try again.";
  }
}

type AssistantProps = { message: UIMessage; isLatest: boolean; busy: boolean; onConfirm: () => void; onEdit: () => void };

function AssistantMessage({ message, isLatest, busy, onConfirm, onEdit }: AssistantProps) {
  return (
    <div className="space-y-2">
      {message.parts.map((part, index) => {
        if (part.type === "text") {
          return part.text.trim() ? (
            <div key={index} className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-2.5 text-sm text-slate-800 shadow-sm ring-1 ring-slate-200">
              <Markdown text={part.text} />
            </div>
          ) : null;
        }
        if (part.type !== "dynamic-tool") return null;
        const preview = previewFrom(part);
        const order = orderFrom(part);
        return (
          <div key={index} className="space-y-2">
            <ToolCallRow part={part} />
            {preview && <PreviewCard preview={preview} actionable={isLatest && !busy} onConfirm={onConfirm} onEdit={onEdit} />}
            {order && <OrderTracker initial={order} />}
          </div>
        );
      })}
    </div>
  );
}

export default function ChatScreen({ profile, onLogout }: { profile: Profile; onLogout: () => void }) {
  const [transport] = useState(() => new DefaultChatTransport({ api: "/api/chat" }));
  const { messages, sendMessage, status, stop, error } = useChat({ transport });
  const [input, setInput] = useState("");
  const [serverCart, setServerCart] = useState<Cart | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (status !== "ready") return;
    let cancelled = false;
    fetch("/api/cart")
      .then((response) => (response.ok ? response.json() : null))
      .then((cart) => {
        if (!cancelled && cart) setServerCart(cart as Cart);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status, messages.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  const cart = busy ? latestCart(messages) ?? serverCart : serverCart ?? latestCart(messages);

  const send = (text: string) => {
    const value = text.trim();
    if (!value || busy) return;
    sendMessage({ text: value });
    setInput("");
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(input);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send(input);
    }
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onLogout();
  };

  const chips = [
    DIET_LABEL[profile.diet] ?? profile.diet,
    ...profile.allergens.map((item) => `No ${item.replace("_", " ")}`),
    profile.city,
    `Budget ${rupees(profile.budget)}`,
  ];

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <h1 className="text-lg font-bold text-slate-900">
          Twiggy <span className="text-orange-500">Genie</span>
        </h1>
        <div className="hidden flex-wrap gap-1.5 md:flex">
          {chips.map((chip) => (
            <span key={chip} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
              {chip}
            </span>
          ))}
        </div>
        <button onClick={logout} className="ml-auto text-sm text-slate-500 hover:text-slate-800">
          Log out
        </button>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[1fr_340px]">
        <section className="flex min-h-0 flex-col rounded-2xl border border-slate-200 bg-slate-50">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="mx-auto mt-10 max-w-md text-center">
                <p className="text-lg font-semibold text-slate-800">Hi{profile.name ? ` ${profile.name}` : ""}! What would you like to eat?</p>
                <p className="mt-1 text-sm text-slate-500">I only suggest dishes that fit your diet and allergies, and I always ask before ordering.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => send(suggestion)}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-orange-300 hover:text-orange-700"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message, index) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-orange-500 px-4 py-2.5 text-sm text-white">
                    {message.parts.map((part, partIndex) => (part.type === "text" ? <span key={partIndex}>{part.text}</span> : null))}
                  </div>
                </div>
              ) : (
                <AssistantMessage
                  key={message.id}
                  message={message}
                  isLatest={index === messages.length - 1}
                  busy={busy}
                  onConfirm={() => send("Yes, place the order")}
                  onEdit={() => {
                    setInput("I'd like to change ");
                    inputRef.current?.focus();
                  }}
                />
              )
            )}
            {status === "submitted" && <div className="text-sm text-slate-400">Genie is thinking…</div>}
            {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Genie could not reply: {readableError(error)}</div>}
            <div ref={bottomRef} />
          </div>
          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              rows={1}
              placeholder="e.g. something spicy under ₹300, no peanuts"
              className="max-h-32 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
            />
            {busy ? (
              <button type="button" onClick={stop} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">
                Stop
              </button>
            ) : (
              <button disabled={!input.trim()} className="rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
                Send
              </button>
            )}
          </form>
        </section>
        <div className="hidden min-h-0 lg:block">
          <CartPanel cart={cart} budget={profile.budget} />
        </div>
      </div>
    </div>
  );
}
