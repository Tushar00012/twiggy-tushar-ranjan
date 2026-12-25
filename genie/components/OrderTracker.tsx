"use client";

import { useEffect, useState } from "react";
import { rupees, shortOrderId, titleCase } from "@/lib/format";
import type { Order } from "@/lib/types";

const FLOW = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const FINAL = new Set(["DELIVERED", "CANCELLED"]);

export default function OrderTracker({ initial }: { initial: Order }) {
  const [order, setOrder] = useState(initial);

  useEffect(() => {
    if (FINAL.has(initial.status)) return;
    const source = new EventSource(`/api/orders/${initial.order_id}/stream`);
    source.addEventListener("status", (event) => {
      const next = JSON.parse((event as MessageEvent).data) as Order;
      setOrder(next);
      if (FINAL.has(next.status)) source.close();
    });
    return () => source.close();
  }, [initial.order_id, initial.status]);

  const reached = new Map(order.events.map((event) => [event.status, event.at]));

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-900">
          Order #{shortOrderId(order.order_id)} · {order.restaurant_name}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-slate-500">{rupees(order.total)}</span>
      </div>
      {order.status === "CANCELLED" ? (
        <div className="font-semibold text-rose-700">Cancelled</div>
      ) : (
        <ol className="space-y-1.5">
          {FLOW.map((status) => {
            const at = reached.get(status);
            const live = order.status === status && !FINAL.has(status);
            return (
              <li key={status} className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${at ? "bg-emerald-500" : "bg-slate-300"} ${live ? "animate-pulse" : ""}`} />
                <span className={at ? "font-medium text-slate-800" : "text-slate-400"}>{titleCase(status)}</span>
                {at && <span className="ml-auto text-xs tabular-nums text-slate-500">{new Date(at).toLocaleTimeString()}</span>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
