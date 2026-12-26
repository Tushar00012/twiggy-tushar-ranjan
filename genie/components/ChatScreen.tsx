"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { DIET_LABEL, rupees } from "@/lib/format";
import { useSpeechOutput, useVoiceRecorder } from "@/lib/speech";
import { applyDrafts, useCartEdits } from "@/lib/cartEdits";
import { fingerprintOf } from "@/lib/gate";
import { lastCartPartIndex, latestCartUpdate, orderFrom, summaryFrom } from "@/lib/toolView";
import type { Cart, OrderSummary, Profile } from "@/lib/types";
import mascot from "@/public/twiggy-genie.webp";
import CartPanel from "./CartPanel";
import GenieAvatar from "./GenieAvatar";
import Markdown from "./Markdown";
import OrderTracker from "./OrderTracker";
import OrdersPanel, { useOrders } from "./OrdersPanel";
import PreferencesDialog from "./PreferencesDialog";
import PreviewCard from "./PreviewCard";
import SuggestionChips from "./SuggestionChips";
import UsualCard from "./UsualCard";
import ToolCallRow from "./ToolCallRow";

const SUGGESTIONS = [
  { icon: "🌶️", text: "Something spicy under ₹300 that arrives in 30 minutes" },
  { icon: "🥗", text: "A light lunch" },
  { icon: "🍛", text: "Biryani for two" },
  { icon: "✨", text: "Surprise me" },
];

const VOICE_REPLIES_KEY = "twiggy.voiceReplies";

function storedVoiceReplies(): boolean {
  try {
    return window.localStorage.getItem(VOICE_REPLIES_KEY) !== "off";
  } catch {
    return true;
  }
}

function MicIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="relative h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

function readableError(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    return parsed.error ?? error.message;
  } catch {
    return error.message || "Please try again";
  }
}

function messageText(message: UIMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join(" ").trim();
}

type AssistantProps = {
  message: UIMessage;
  isLatest: boolean;
  busy: boolean;
  address: string;
  liveCart: Cart | null;
  confirmedCart: Cart | null;
  onConfirm: (text: string) => void;
  onEdit: () => void;
};

function withLiveCart(summary: OrderSummary | null, live: Cart | null): OrderSummary | null {
  if (!summary || !live) return summary;
  if (live.items.length === 0) return null;
  return { ...summary, cart: live, total: live.subtotal, eta_minutes: live.eta_minutes ?? summary.eta_minutes, needs_high_value_ack: live.needs_high_value_ack };
}

function AssistantMessage({ message, isLatest, busy, address, liveCart, confirmedCart, onConfirm, onEdit }: AssistantProps) {
  const cardIndex = lastCartPartIndex(message.parts);
  return (
    <div className="flex gap-3">
      <GenieAvatar size={34} className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-2">
        <span className="sr-only">Genie said:</span>
        {message.parts.map((part, index) => {
          if (part.type === "text") {
            return part.text.trim() ? (
              <div key={index} className="w-fit max-w-[92%] rounded-2xl rounded-tl-md bg-[#FBF6EC] px-4 py-2.5 text-[15px] text-slate-800 ring-1 ring-[#EFE4CF]">
                <Markdown text={part.text} />
              </div>
            ) : null;
          }
          if (part.type !== "dynamic-tool") return null;
          const preview = index === cardIndex ? withLiveCart(summaryFrom(part, address), isLatest ? liveCart : confirmedCart) : null;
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
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex items-center gap-3">
      <GenieAvatar size={34} />
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-md bg-[#FBF6EC] px-4 py-3.5 ring-1 ring-[#EFE4CF]">
        {[0, 150, 300].map((delay) => (
          <span key={delay} aria-hidden className="h-2 w-2 animate-bounce rounded-full bg-[#1E7B34]/60" style={{ animationDelay: `${delay}ms` }} />
        ))}
        <span className="sr-only">Genie is thinking</span>
      </div>
    </div>
  );
}

type ChatScreenProps = { profile: Profile; onLogout: () => void; onProfileChange: (profile: Profile) => void };

export default function ChatScreen({ profile, onLogout, onProfileChange }: ChatScreenProps) {
  const voiceTurn = useRef(false);
  const voiceRepliesRef = useRef(true);
  const speechRef = useRef<ReturnType<typeof useSpeechOutput> | null>(null);
  const [transport] = useState(() => new DefaultChatTransport({ api: "/api/chat" }));
  const { messages, sendMessage, status, stop, error, regenerate } = useChat({
    transport,
    onFinish: ({ message, isAbort, isError }) => {
      setOrdersVersion((version) => version + 1);
      const spoken = voiceTurn.current;
      voiceTurn.current = false;
      if (!spoken) return;
      if (!isAbort && !isError && voiceRepliesRef.current) speechRef.current?.finish(messageText(message));
      else speechRef.current?.stop();
    },
  });
  const [input, setInput] = useState("");
  const [serverCart, setServerCart] = useState<Cart | null>(null);
  const cartEditedRef = useRef(false);
  const sendingRef = useRef(false);
  const [confirmedCards, setConfirmedCards] = useState<Record<string, Cart>>({});
  const cartEdits = useCartEdits((saved) => {
    setServerCart(saved);
    cartEditedRef.current = true;
  });
  const { editCount } = cartEdits;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const welcomeRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const [showJump, setShowJump] = useState(false);
  const cartDialogRef = useRef<HTMLDialogElement>(null);
  const preferencesRef = useRef<HTMLDialogElement>(null);
  const [ordersVersion, setOrdersVersion] = useState(0);
  const orders = useOrders(ordersVersion);
  const [notice, setNotice] = useState("");
  const busy = status === "submitted" || status === "streaming";
  const speech = useSpeechOutput();
  const [voiceReplies, setVoiceReplies] = useState(storedVoiceReplies);
  const voice = useVoiceRecorder({
    onTranscript: (text) => {
      setInput(text);
      requestAnimationFrame(resize);
      send(text, true);
    },
  });
  const recording = voice.state === "recording";
  const transcribing = voice.state === "transcribing";

  useEffect(() => {
    if (!recording) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") voice.cancel();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [recording, voice]);

  useEffect(() => {
    speechRef.current = speech;
    voiceRepliesRef.current = voiceReplies;
  });

  useEffect(() => {
    if (!voiceTurn.current || !voiceRepliesRef.current) return;
    const last = messages[messages.length - 1];
    if (last?.role === "assistant") speechRef.current?.feed(messageText(last));
  }, [messages]);

  const toolCart = latestCartUpdate(messages);
  const [appliedToolCart, setAppliedToolCart] = useState<string | null>(null);
  if (toolCart && toolCart.id !== appliedToolCart) {
    setAppliedToolCart(toolCart.id);
    setServerCart(toolCart.cart);
  }
  const toolCartRef = useRef<string | null>(null);
  useEffect(() => {
    toolCartRef.current = appliedToolCart;
  }, [appliedToolCart]);

  useEffect(() => {
    if (status !== "ready") return;
    let cancelled = false;
    const editsAtStart = editCount();
    const toolCartAtStart = toolCartRef.current;
    fetch("/api/cart")
      .then((response) => (response.ok ? response.json() : null))
      .then((cart) => {
        if (!cancelled && cart && editCount() === editsAtStart && toolCartRef.current === toolCartAtStart) setServerCart(cart as Cart);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status, messages.length, editCount]);

  useEffect(() => {
    welcomeRef.current = messages.length === 0;
  }, [messages.length]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const follow = () => {
      if (pinnedRef.current && !welcomeRef.current) scroller.scrollTop = scroller.scrollHeight;
    };
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const onChatScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const top = scroller.scrollTop;
    const movedUp = top < lastScrollTopRef.current - 2;
    lastScrollTopRef.current = top;
    const atBottom = scroller.scrollHeight - top - scroller.clientHeight < 48;
    if (atBottom) pinnedRef.current = true;
    else if (movedUp) pinnedRef.current = false;
    setShowJump(!pinnedRef.current && !welcomeRef.current);
  };

  const jumpToLatest = (smooth = true) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    pinnedRef.current = true;
    setShowJump(false);
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };

  const cart = applyDrafts(serverCart, cartEdits.drafts);
  const lastMessage = messages[messages.length - 1];
  const announcement = status === "ready" && lastMessage?.role === "assistant" ? messageText(lastMessage).slice(0, 400) : "";
  const cartCount = (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);

  const resize = () => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  };

  const send = async (text: string, viaVoice = false) => {
    const value = text.trim();
    if (!value || busy || sendingRef.current) return;
    sendingRef.current = true;
    const onScreen = cart && cart.items.length > 0 ? cart : null;
    const confirmedCart = onScreen
      ? { fingerprint: fingerprintOf(onScreen.items, onScreen.subtotal), total: onScreen.subtotal, needsHighValueAck: onScreen.needs_high_value_ack }
      : null;
    speech.stop();
    jumpToLatest(false);
    setInput("");
    requestAnimationFrame(resize);
    voiceTurn.current = viaVoice;
    if (viaVoice && voiceReplies) speech.begin();
    try {
      await cartEdits.flush();
      const cartEdited = cartEditedRef.current;
      cartEditedRef.current = false;
      sendMessage({ text: value }, { body: { voice: viaVoice, cartEdited, confirmedCart } });
    } finally {
      sendingRef.current = false;
    }
  };

  const toggleMic = () => {
    if (recording) {
      voice.stop();
      return;
    }
    if (transcribing) return;
    speech.stop();
    void voice.start();
  };

  const toggleVoiceReplies = () => {
    const next = !voiceReplies;
    setVoiceReplies(next);
    if (!next) speech.stop();
    try {
      window.localStorage.setItem(VOICE_REPLIES_KEY, next ? "on" : "off");
    } catch {}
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

  const openPreferences = () => preferencesRef.current?.showModal();

  const savePreferences = (next: Profile) => {
    onProfileChange(next);
    setNotice("Preferences saved. Genie will use them from your next message.");
    window.setTimeout(() => setNotice(""), 5000);
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    onLogout();
  };

  const avoids = profile.allergens.map((item) => item.replace("_", " "));
  const chips = [
    { icon: "🥗", label: DIET_LABEL[profile.diet] ?? profile.diet },
    ...(avoids.length ? [{ icon: "🚫", label: `No ${avoids.join(", ")}` }] : []),
    { icon: "📍", label: profile.city },
    { icon: "💰", label: `Budget ${rupees(profile.budget)}` },
  ];

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#FEF8EC]">
      <header className="border-b border-[#EFE4CF] bg-[#FEF8EC]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-6">
          <GenieAvatar size={36} />
          <p className="hidden whitespace-nowrap text-base font-extrabold tracking-tight min-[400px]:block sm:text-lg">
            <span className="text-[#1B5E2B]">Twiggy</span> <span className="text-[#C2560C]">Genie</span>
          </p>
          <button
            type="button"
            onClick={openPreferences}
            className="group ml-2 hidden items-center gap-1.5 rounded-full p-1 text-left hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#1E7B34] md:flex"
          >
            <span className="sr-only">Edit your preferences: </span>
            {chips.map((chip) => (
              <span key={chip.label} className="whitespace-nowrap rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-[#EFE4CF]">
                <span aria-hidden>{chip.icon} </span>
                {chip.label}
              </span>
            ))}
            <span aria-hidden className="whitespace-nowrap px-2 text-xs font-semibold text-[#1E7B34] group-hover:underline">
              ✏️ Edit
            </span>
          </button>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={openPreferences}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-800 ring-1 ring-[#EFE4CF] hover:bg-[#FFFBF3] focus-visible:outline-2 focus-visible:outline-[#1E7B34] md:hidden"
            >
              <span aria-hidden>⚙️</span>
              <span className="sr-only">Edit your </span>
              <span className="max-[419px]:sr-only">Preferences</span>
            </button>
            <button
              type="button"
              onClick={() => cartDialogRef.current?.showModal()}
              className="relative flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-800 ring-1 ring-[#EFE4CF] hover:bg-[#FFFBF3] focus-visible:outline-2 focus-visible:outline-[#1E7B34] lg:hidden"
            >
              <span aria-hidden>🛍️</span>
              {cartCount > 0 ? `${cartCount} · ${rupees(cart?.subtotal ?? 0)}` : "Cart"}
              <span className="sr-only">, open your cart and past orders</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-black/5 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid min-h-0 w-full max-w-[1440px] flex-1 gap-4 p-3 sm:p-4 lg:grid-cols-[1fr_360px] lg:gap-5 lg:p-5">
        <main className="flex min-h-0 flex-col overflow-hidden rounded-3xl bg-white shadow-[0_10px_40px_-20px_rgba(27,94,43,0.25)] ring-1 ring-black/5">
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div ref={scrollerRef} onScroll={onChatScroll} className="relative min-h-0 flex-1 overflow-y-auto">
              <div ref={contentRef} className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
                {notice && (
                  <p role="status" className="rounded-2xl bg-[#E5F3E7] px-4 py-3 text-sm font-medium text-[#1B5E2B] ring-1 ring-[#1E7B34]/20">
                    ✓ {notice}
                  </p>
                )}

                {messages.length === 0 && (
                  <div className="flex flex-col items-center pb-4 pt-2 text-center">
                    <Image src={mascot} alt="" priority className="h-32 w-32 sm:h-40 sm:w-40" />
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                      Hi{profile.name ? ` ${profile.name}` : ""}, what are you craving?
                    </h1>
                    <p className="mt-2 max-w-md text-[15px] text-slate-600">
                      Type or tap 🎤 and just say it, in English, Hindi or Hinglish. Genie only suggests dishes that are safe for you and always asks before ordering.
                    </p>
                    <UsualCard
                      key={`usual|${profile.city}|${profile.diet}|${profile.allergens.join(",")}|${profile.budget}|${ordersVersion}`}
                      onOrder={(text) => void send(text)}
                    />
                    <SuggestionChips
                      key={`${profile.city}|${profile.diet}|${profile.allergens.join(",")}|${profile.budget}`}
                      fallback={SUGGESTIONS}
                      onPick={(text) => void send(text)}
                    />
                  </div>
                )}

                {messages.map((message, index) =>
                  message.role === "user" ? (
                    <div key={message.id} className="flex justify-end">
                      <p className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-tr-md bg-[#1E7B34] px-4 py-2.5 text-[15px] text-white">
                        <span className="sr-only">You said: </span>
                        {messageText(message)}
                      </p>
                    </div>
                  ) : (
                    <AssistantMessage
                      key={message.id}
                      message={message}
                      isLatest={index === messages.length - 1}
                      busy={busy}
                      address={profile.address}
                      liveCart={cart}
                      confirmedCart={confirmedCards[message.id] ?? null}
                      onConfirm={(text) => {
                        if (cart && cart.items.length > 0) setConfirmedCards((current) => ({ ...current, [message.id]: cart }));
                        void send(text);
                      }}
                      onEdit={() => {
                        setInput("I'd like to change ");
                        inputRef.current?.focus();
                      }}
                    />
                  )
                )}

                {status === "submitted" && <Thinking />}

                {error && (
                  <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
                    <span className="flex-1">Genie couldn&apos;t reply: {readableError(error)}</span>
                    <button
                      type="button"
                      onClick={() => regenerate()}
                      className="rounded-lg bg-white px-3 py-1.5 font-semibold text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-rose-700"
                    >
                      Try again
                    </button>
                  </div>
                )}
              </div>
            </div>
            {showJump && messages.length > 0 && (
              <button
                type="button"
                onClick={() => jumpToLatest()}
                className="absolute bottom-4 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white py-2 pl-3 pr-4 text-sm font-semibold leading-none text-[#1E7B34] shadow-[0_6px_20px_-6px_rgba(15,23,42,0.35)] ring-1 ring-[#1E7B34]/25 transition hover:bg-[#F3FAF4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
              >
                <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                  <path d="M10 4v12M5 11l5 5 5-5" />
                </svg>
                Latest
                <span className="sr-only"> messages</span>
              </button>
            )}
          </div>

          <form onSubmit={onSubmit} className="border-t border-slate-100 bg-white px-3 pb-3 pt-3 sm:px-6">
            <div className="mx-auto max-w-3xl">
              <label htmlFor="message" className="sr-only">
                Message Genie
              </label>
              <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-1.5 pl-4 transition focus-within:border-[#1E7B34] focus-within:ring-4 focus-within:ring-[#1E7B34]/15">
                <textarea
                  ref={inputRef}
                  id="message"
                  value={input}
                  onChange={(event) => {
                    setInput(event.target.value);
                    resize();
                  }}
                  onKeyDown={onKeyDown}
                  rows={1}
                  placeholder={recording ? "Listening… bolo, kya khaana hai?" : transcribing ? "Writing down what you said…" : "e.g. spicy biryani under ₹300"}
                  className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[15px] text-slate-900 outline-none placeholder:text-slate-400"
                />
                {voice.supported && (
                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-pressed={recording}
                    aria-busy={transcribing}
                    aria-label={recording ? "Stop and send voice message" : transcribing ? "Transcribing your voice message" : "Speak your order"}
                    title={recording ? "Stop and send" : "Speak your order in English, Hindi or Hinglish"}
                    className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34] ${
                      recording ? "bg-rose-600 text-white" : transcribing ? "cursor-wait bg-[#E5F3E7] text-[#1B5E2B]" : "bg-[#FEF0D6] text-slate-800 hover:bg-[#FDE3B5]"
                    }`}
                  >
                    {recording && (
                      <span
                        aria-hidden
                        className="absolute inset-0 rounded-xl bg-rose-500/35 transition-transform duration-100"
                        style={{ transform: `scale(${1 + voice.level * 0.6})` }}
                      />
                    )}
                    {transcribing ? (
                      <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : recording ? (
                      <span aria-hidden className="relative h-3.5 w-3.5 rounded-[3px] bg-white" />
                    ) : (
                      <MicIcon />
                    )}
                  </button>
                )}
                {busy ? (
                  <button
                    type="button"
                    onClick={stop}
                    className="h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="h-11 rounded-xl bg-[#1E7B34] px-5 text-sm font-semibold text-white hover:bg-[#17652A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
                  >
                    Send
                  </button>
                )}
              </div>
              <div className="mt-2 flex min-h-5 flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span aria-live="polite" className={voice.error || recording ? "font-medium text-rose-700" : transcribing ? "font-medium text-[#1B5E2B]" : ""}>
                  {voice.error ||
                    (recording
                      ? `🎙️ Listening 0:${String(voice.seconds).padStart(2, "0")} · sends when you pause · Esc to cancel`
                      : transcribing
                        ? "✍️ Understanding what you said…"
                        : "")}
                </span>
                {voice.state === "idle" && !voice.error && <span className="hidden sm:inline">Enter to send · Genie always asks before placing an order</span>}
                {speech.supported &&
                  (speech.speaking || speech.preparing ? (
                    <button
                      type="button"
                      onClick={speech.stop}
                      className="rounded-full bg-[#E5F3E7] px-2.5 py-1 font-semibold text-[#1B5E2B] hover:bg-[#d5ecd9] focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
                    >
                      {speech.preparing ? "🔊 Genie is getting ready to speak… · Stop" : "🔊 Genie is speaking · Stop"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={toggleVoiceReplies}
                      aria-pressed={voiceReplies}
                      title="When you speak to Genie, it reads its reply aloud"
                      className="rounded-full px-2.5 py-1 font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
                    >
                      {voiceReplies ? "🔊 Spoken replies on" : "🔇 Spoken replies off"}
                    </button>
                  ))}
              </div>
            </div>
          </form>
        </main>

        <div className="-m-1 hidden min-h-0 flex-col gap-4 overflow-y-auto p-1 lg:flex">
          <CartPanel cart={cart} budget={profile.budget} onQuantityChange={cartEdits.change} error={cartEdits.error} />
          <OrdersPanel state={orders.state} onRetry={orders.retry} />
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <PreferencesDialog key={JSON.stringify(profile)} ref={preferencesRef} profile={profile} onSaved={savePreferences} />

      <dialog
        ref={cartDialogRef}
        aria-label="Your cart"
        onClick={(event) => {
          if (event.target === cartDialogRef.current) cartDialogRef.current?.close();
        }}
        className="m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-3xl bg-transparent p-0 backdrop:bg-black/40 sm:m-auto sm:max-w-md sm:rounded-3xl"
      >
        <div className="max-h-[85dvh] space-y-3 overflow-y-auto rounded-t-3xl bg-[#FEF8EC] p-3 sm:rounded-3xl">
          <CartPanel
            cart={cart}
            budget={profile.budget}
            onClose={() => cartDialogRef.current?.close()}
            onQuantityChange={cartEdits.change}
            error={cartEdits.error}
          />
          <OrdersPanel state={orders.state} onRetry={orders.retry} />
        </div>
      </dialog>
    </div>
  );
}
