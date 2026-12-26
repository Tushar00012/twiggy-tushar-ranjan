"use client";

import { useEffect, useState } from "react";
import { rupees, titleCase } from "@/lib/format";
import type { Suggestions } from "@/lib/types";

export type StaticSuggestion = { icon: string; text: string };

type State = { kind: "loading" } | { kind: "fallback" } | { kind: "ready"; data: Suggestions };

const CHIP =
  "flex items-center gap-3 rounded-2xl border border-[#EFE4CF] bg-[#FFFCF6] p-3.5 text-left text-[15px] font-medium text-slate-800 transition hover:-translate-y-0.5 hover:border-[#1E7B34]/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]";

const SLOT_ICON: Record<string, string> = { breakfast: "🍳", lunch: "🍛", snacks: "☕", dinner: "🍽️", late_night: "🌙" };

function useSuggestions(): State {
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/suggestions", { cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Suggestions>;
      })
      .then((data) => setState(data.picks.length ? { kind: "ready", data } : { kind: "fallback" }))
      .catch((error: unknown) => {
        if ((error as Error).name !== "AbortError") setState({ kind: "fallback" });
      });
    return () => controller.abort();
  }, []);
  return state;
}

function StaticChips({ items, onPick }: { items: StaticSuggestion[]; onPick: (text: string) => void }) {
  return (
    <div className="mt-6 grid w-full gap-2.5 sm:grid-cols-2">
      {items.map((item) => (
        <button key={item.text} type="button" onClick={() => onPick(item.text)} className={CHIP}>
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF0D6] text-xl">
            {item.icon}
          </span>
          {item.text}
        </button>
      ))}
    </div>
  );
}

export default function SuggestionChips({ fallback, onPick }: { fallback: StaticSuggestion[]; onPick: (text: string) => void }) {
  const state = useSuggestions();

  if (state.kind === "fallback") return <StaticChips items={fallback} onPick={onPick} />;

  if (state.kind === "loading") {
    return (
      <div className="mt-6 w-full" aria-busy="true" aria-label="Finding ideas for right now">
        <div className="mx-auto h-8 w-64 animate-pulse rounded-full bg-[#FEF0D6]" />
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {fallback.map((item) => (
            <div key={item.text} className="h-[68px] animate-pulse rounded-2xl bg-[#FFF7EA]" />
          ))}
        </div>
      </div>
    );
  }

  const { context, picks } = state.data;
  const icon = SLOT_ICON[context.slot] ?? "🍽️";

  return (
    <section className="mt-6 w-full" aria-labelledby="ideas-now">
      <p
        id="ideas-now"
        className="mx-auto inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 rounded-full bg-[#FEF0D6] px-4 py-1.5 text-sm font-semibold text-[#7A4B00]"
      >
        {context.headline}
        <span className="hidden whitespace-nowrap font-normal text-[#7A4B00]/80 sm:inline">· {context.local_time}</span>
      </p>
      <p className="mt-2 text-sm text-slate-600">
        {context.mood ? `Genie picked ${context.mood}.` : `Ideas for ${context.slot_label.toLowerCase()}, safe for you.`}
      </p>
      <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {picks.map((pick) => (
          <li key={pick.dish_id}>
            <button
              type="button"
              onClick={() => onPick(`I'd like the ${pick.dish_name} from ${pick.restaurant_name}`)}
              className={`${CHIP} w-full`}
            >
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF0D6] text-xl">
                {icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{titleCase(pick.dish_name)}</span>
                <span className="block truncate text-[13px] font-normal text-slate-500">
                  {pick.restaurant_name} · {rupees(pick.price)} · ~{pick.eta_minutes} min
                </span>
                <span className="mt-0.5 block text-[12px] font-semibold text-[#1E7B34]">{pick.reason}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => onPick(fallback[fallback.length - 1]?.text ?? "Surprise me")}
        className="mt-3 text-sm font-semibold text-[#1E7B34] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
      >
        Something else? Surprise me
      </button>
    </section>
  );
}
