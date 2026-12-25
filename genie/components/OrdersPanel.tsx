"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { dateTime, rupees, shortOrderId, titleCase } from "@/lib/format";
import type { Order } from "@/lib/types";

export type OrdersState = { kind: "loading" } | { kind: "error" } | { kind: "ready"; orders: Order[] };

const FINISHED = new Set(["DELIVERED", "CANCELLED"]);
const ACTIVE_POLL_MS = 20_000;
const COLLAPSED_COUNT = 3;

const BADGE: Record<string, string> = {
  DELIVERED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-200",
};

export function useOrders(version: number) {
  const [state, setState] = useState<OrdersState>({ kind: "loading" });

  const reload = useCallback(() => {
    return fetch("/api/orders", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<{ orders: Order[] }>;
      })
      .then((data) => setState({ kind: "ready", orders: data.orders }))
      .catch(() => setState((current) => (current.kind === "ready" ? current : { kind: "error" })));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, version]);

  const hasActive = state.kind === "ready" && state.orders.some((order) => !FINISHED.has(order.status));
  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => void reload(), ACTIVE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [hasActive, reload]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    void reload();
  }, [reload]);

  return { state, retry };
}

function OrderId({ orderId }: { orderId: string }) {
  const [copied, setCopied] = useState(false);
  const short = shortOrderId(orderId);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orderId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
      <span>
        Order <span className="font-mono font-semibold tracking-wide text-slate-800">#{short}</span>
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        title={orderId}
        className="rounded-md px-1.5 py-0.5 font-semibold text-[#1E7B34] hover:bg-[#E5F3E7] focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
      >
        {copied ? "Copied" : "Copy"}
        <span className="sr-only"> full order ID {short}</span>
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Order ID copied" : ""}
      </span>
    </p>
  );
}

function OrderCard({ order }: { order: Order }) {
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <li className="relative rounded-2xl bg-[#FBF7EF] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-slate-900">{order.restaurant_name}</h3>
          <OrderId orderId={order.order_id} />
          <p className="mt-0.5 text-xs text-slate-500">Ordered {dateTime(order.placed_at)}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${BADGE[order.status] ?? "bg-amber-50 text-amber-800 ring-amber-200"}`}
        >
          {titleCase(order.status)}
        </span>
      </div>

      <ul className="mt-2 space-y-0.5 text-sm text-slate-700">
        {order.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">
              {item.quantity} × {item.name}
            </span>
            <span className="shrink-0 tabular-nums text-slate-500">{rupees(item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-t border-dashed border-slate-300/70 pt-2">
        <p className="text-xs text-slate-700">
          {order.delivered_at ? (
            <>
              <span aria-hidden>✅ </span>Delivered {dateTime(order.delivered_at)}
            </>
          ) : order.status === "CANCELLED" ? (
            "Not delivered: cancelled"
          ) : (
            <>
              <span aria-hidden>🛵 </span>Arriving in about {order.eta_minutes} min
            </>
          )}
        </p>
        <p className="text-xs text-slate-600">
          {itemCount} {itemCount === 1 ? "item" : "items"} · <span className="text-sm font-bold tabular-nums text-slate-900">{rupees(order.total)}</span>
        </p>
      </div>
    </li>
  );
}

type Props = { state: OrdersState; onRetry: () => void; className?: string };

export default function OrdersPanel({ state, onRetry, className = "" }: Props) {
  const titleId = useId();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const orders = state.kind === "ready" ? state.orders : [];
  const shown = expanded ? orders : orders.slice(0, COLLAPSED_COUNT);
  const spent = orders.filter((order) => order.status === "DELIVERED").reduce((sum, order) => sum + order.total, 0);

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={state.kind === "loading"}
      className={`rounded-3xl bg-white p-5 shadow-[0_10px_40px_-20px_rgba(27,94,43,0.25)] ring-1 ring-black/5 ${className}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-lg font-bold text-slate-900">
          Your orders
        </h2>
        {orders.length > 0 && <span className="text-sm text-slate-500">{orders.length} recent</span>}
      </div>
      {spent > 0 && <p className="mt-0.5 text-sm text-slate-500">{rupees(spent)} spent on delivered orders</p>}

      {state.kind === "loading" && (
        <ul className="mt-4 space-y-2.5" aria-label="Loading your orders">
          {[0, 1].map((key) => (
            <li key={key} className="h-24 animate-pulse rounded-2xl bg-[#FBF7EF]" />
          ))}
        </ul>
      )}

      {state.kind === "error" && (
        <div role="alert" className="mt-4 rounded-2xl bg-rose-50 p-4 text-center">
          <p className="text-sm text-rose-800">We couldn&apos;t load your orders</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 rounded-xl bg-white px-4 py-1.5 text-sm font-semibold text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-rose-700"
          >
            Try again
          </button>
        </div>
      )}

      {state.kind === "ready" && orders.length === 0 && (
        <p className="mt-3 rounded-2xl bg-[#FBF7EF] px-4 py-5 text-center text-sm text-slate-600">
          No orders yet. Orders you place with Genie show up here
        </p>
      )}

      {shown.length > 0 && (
        <ul id={listId} className="mt-4 space-y-2.5">
          {shown.map((order) => (
            <OrderCard key={order.order_id} order={order} />
          ))}
        </ul>
      )}

      {orders.length > COLLAPSED_COUNT && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 w-full rounded-xl py-2 text-sm font-semibold text-[#1E7B34] hover:bg-[#E5F3E7] focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
        >
          {expanded ? "Show fewer orders" : `Show all ${orders.length} orders`}
        </button>
      )}
    </section>
  );
}
