"use client";

import { useEffect, useState } from "react";
import { rupees, titleCase } from "@/lib/format";
import type { UsualOrder } from "@/lib/types";

function useUsual(): UsualOrder | null {
  const [usual, setUsual] = useState<UsualOrder | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/usual", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<UsualOrder>) : null))
      .then((data) => setUsual(data))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return usual;
}

export default function UsualCard({ onOrder }: { onOrder: (text: string) => void }) {
  const usual = useUsual();
  if (!usual?.found || !usual.restaurant_open) return null;
  const kept = usual.items.filter((item) => item.allowed);
  if (!kept.length) return null;
  const left = usual.items.filter((item) => !item.allowed);
  const summary = kept.map((item) => `${item.quantity} × ${titleCase(item.name)}`).join(", ");

  return (
    <section
      aria-labelledby="usual-title"
      className="mt-6 w-full rounded-2xl border border-[#1E7B34]/25 bg-[#F1F8EE] p-4 text-left"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-xl">
          🔁
        </span>
        <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-0">
          <h2 id="usual-title" className="text-[15px] font-semibold text-[#14532D]">
            {usual.prompt}
          </h2>
          <p className="text-[13px] text-slate-600 sm:truncate">
            {summary} · {rupees(usual.total)}
            {usual.eta_minutes ? ` · ~${usual.eta_minutes} min` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOrder(`Order my usual from ${usual.restaurant_name}`)}
          className="w-full rounded-xl bg-[#1E7B34] px-4 py-2 sm:w-auto text-sm font-semibold text-white transition hover:bg-[#17652A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
        >
          Order my usual
        </button>
      </div>
      {left.length > 0 && (
        <p className="mt-2 text-[12px] text-[#7A4B00]">
          Left out: {left.map((item) => `${titleCase(item.name)} (${item.reasons.join(", ")})`).join("; ")}
        </p>
      )}
      {usual.over_budget && <p className="mt-2 text-[12px] text-[#7A4B00]">This is above your usual budget.</p>}
    </section>
  );
}
