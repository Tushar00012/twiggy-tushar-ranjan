"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { dateTime, rupees, titleCase } from "@/lib/format";
import type { Order } from "@/lib/types";

export type OrdersDialogHandle = { open: () => void };

type State = { kind: "loading" } | { kind: "error" } | { kind: "ready"; orders: Order[] };

const BADGE: Record<string, string> = {
  DELIVERED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-200",
};

function OrderCard({ order }: { order: Order }) {
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <li className="rounded-2xl bg-white p-4 ring-1 ring-[#EFE4CF]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-bold text-slate-900">{order.restaurant_name}</h3>
          <p className="mt-0.5 text-xs text-slate-500">Ordered {dateTime(order.placed_at)}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${BADGE[order.status] ?? "bg-amber-50 text-amber-800 ring-amber-200"}`}
        >
          {titleCase(order.status)}
        </span>
      </div>

      <ul className="mt-3 space-y-1 text-sm text-slate-700">
        {order.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">
              {item.quantity} × {item.name}
            </span>
            <span className="shrink-0 tabular-nums text-slate-500">{rupees(item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-2 border-t border-dashed border-slate-200 pt-3">
        <p className="text-sm text-slate-700">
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
        <p className="text-sm text-slate-600">
          {itemCount} {itemCount === 1 ? "item" : "items"} ·{" "}
          <span className="text-base font-bold tabular-nums text-slate-900">{rupees(order.total)}</span>
        </p>
      </div>
    </li>
  );
}

const OrdersDialog = forwardRef<OrdersDialogHandle>(function OrdersDialog(_props, ref) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ kind: "loading" });

  async function load() {
    setState((current) => (current.kind === "ready" ? current : { kind: "loading" }));
    try {
      const response = await fetch("/api/orders", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const data = (await response.json()) as { orders: Order[] };
      setState({ kind: "ready", orders: data.orders });
    } catch {
      setState({ kind: "error" });
    }
  }

  useImperativeHandle(ref, () => ({
    open: () => {
      dialogRef.current?.showModal();
      void load();
    },
  }));

  const close = () => dialogRef.current?.close();
  const delivered = state.kind === "ready" ? state.orders.filter((order) => order.status === "DELIVERED") : [];
  const spent = delivered.reduce((sum, order) => sum + order.total, 0);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="orders-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-3xl bg-[#FEF8EC] p-0 shadow-2xl backdrop:bg-black/40 sm:m-auto sm:max-h-[88dvh] sm:max-w-lg sm:rounded-3xl"
    >
      <div className="flex max-h-[92dvh] flex-col sm:max-h-[88dvh]">
        <div className="border-b border-[#EFE4CF] bg-white px-6 pb-4 pt-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="orders-title" className="text-xl font-bold tracking-tight text-slate-900">
              Your orders
            </h2>
            <button
              type="button"
              onClick={close}
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
            >
              Close
            </button>
          </div>
          <p className="mt-1 text-sm text-slate-600" aria-live="polite">
            {state.kind === "ready" && state.orders.length > 0
              ? `${state.orders.length} recent ${state.orders.length === 1 ? "order" : "orders"} · ${rupees(spent)} spent on delivered orders`
              : "Your last 20 orders, newest first"}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6" aria-busy={state.kind === "loading"}>
          {state.kind === "loading" && (
            <ul className="space-y-3" aria-label="Loading your orders">
              {[0, 1, 2].map((key) => (
                <li key={key} className="h-32 animate-pulse rounded-2xl bg-white ring-1 ring-[#EFE4CF]" />
              ))}
            </ul>
          )}

          {state.kind === "error" && (
            <div role="alert" className="rounded-2xl bg-rose-50 p-5 text-center">
              <p className="text-sm text-rose-800">We couldn&apos;t load your orders. Check your connection and try again</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-3 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-rose-700"
              >
                Try again
              </button>
            </div>
          )}

          {state.kind === "ready" && state.orders.length === 0 && (
            <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-[#EFE4CF]">
              <p className="text-3xl" aria-hidden>
                🍽️
              </p>
              <p className="mt-2 font-semibold text-slate-900">No orders yet</p>
              <p className="mt-1 text-sm text-slate-600">Ask Genie for something tasty and your orders will show up here</p>
            </div>
          )}

          {state.kind === "ready" && state.orders.length > 0 && (
            <ul className="space-y-3">
              {state.orders.map((order) => (
                <OrderCard key={order.order_id} order={order} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
});

export default OrdersDialog;
