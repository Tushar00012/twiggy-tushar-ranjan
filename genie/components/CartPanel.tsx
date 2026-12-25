import { useId, useState } from "react";
import { HIGH_VALUE_LIMIT } from "@/lib/config";
import { rupees } from "@/lib/format";
import type { Cart, CartLine } from "@/lib/types";

export const MAX_QUANTITY = 20;

type Props = {
  cart: Cart | null;
  budget: number;
  className?: string;
  onClose?: () => void;
  onQuantityChange?: (item: CartLine, quantity: number) => void;
  error?: string;
};

const STEP_BUTTON =
  "flex h-8 w-8 items-center justify-center text-lg font-bold leading-none text-[#1E7B34] hover:bg-[#E5F3E7] active:bg-[#CFE8D4] disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1E7B34]";

export default function CartPanel({ cart, budget, className = "", onClose, onQuantityChange, error = "" }: Props) {
  const titleId = useId();
  const [announcement, setAnnouncement] = useState("");

  const change = (item: CartLine, quantity: number) => {
    if (!onQuantityChange) return;
    onQuantityChange(item, quantity);
    setAnnouncement(quantity === 0 ? `${item.name} removed from your cart` : `${item.name}: ${quantity} in your cart`);
  };

  const items = cart?.items ?? [];
  const subtotal = cart?.subtotal ?? 0;
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const over = subtotal > budget && items.length > 0;
  const used = budget > 0 ? Math.min(100, Math.round((subtotal / budget) * 100)) : 0;

  return (
    <aside aria-labelledby={titleId} className={`relative flex flex-col rounded-3xl bg-white p-5 shadow-[0_10px_40px_-20px_rgba(27,94,43,0.25)] ring-1 ring-black/5 ${className}`}>
      <div className="flex items-center gap-2">
        <h2 id={titleId} className="text-lg font-bold text-slate-900">
          Your cart
        </h2>
        {count > 0 && (
          <span className="mr-auto text-sm text-slate-500">
            {count} {count === 1 ? "item" : "items"}
          </span>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#1E7B34]"
          >
            Close
          </button>
        )}
      </div>
      {cart?.restaurant_name && items.length > 0 && <p className="mt-0.5 truncate text-sm text-slate-500">from {cart.restaurant_name}</p>}

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FEF0D6] text-3xl">
            🛍️
          </span>
          <p className="mt-3 font-semibold text-slate-800">Your cart is empty</p>
          <p className="mt-1 max-w-[220px] text-sm text-slate-500">Dishes Genie adds for you show up here.</p>
        </div>
      ) : (
        <ul className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
          {items.map((item) => {
            return (
              <li key={item.dish_id} className="rounded-2xl bg-[#FBF7EF] p-3">
                <div className="flex items-start gap-3 text-sm">
                  <span className="flex-1 font-medium text-slate-800">{item.name}</span>
                  <span className="tabular-nums font-semibold text-slate-900">{rupees(item.line_total)}</span>
                </div>
                {item.checks.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {item.checks.map((check) => (
                      <span key={check} className="rounded-full bg-[#E5F3E7] px-2 py-0.5 text-[11px] font-medium text-[#1B5E2B]">
                        {check}
                      </span>
                    ))}
                  </div>
                )}
                {onQuantityChange ? (
                  <div className="mt-2.5 flex items-center gap-3">
                    <div role="group" aria-label={`Quantity of ${item.name}`} className="flex items-center overflow-hidden rounded-xl bg-white ring-1 ring-[#D7E9DA]">
                      <button
                        type="button"
                        onClick={() => change(item, item.quantity - 1)}
                        aria-label={item.quantity === 1 ? `Decrease ${item.name} to zero and remove it` : `Decrease ${item.name}`}
                        className={STEP_BUTTON}
                      >
                        −
                      </button>
                      <span className="min-w-7 text-center text-sm font-bold tabular-nums text-slate-900" aria-live="off">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={item.quantity >= MAX_QUANTITY}
                        onClick={() => change(item, item.quantity + 1)}
                        aria-label={`Increase ${item.name}`}
                        className={STEP_BUTTON}
                      >
                        +
                      </button>
                    </div>
                    <span className="text-xs text-slate-500">{rupees(item.price)} each</span>
                    <button
                      type="button"
                      onClick={() => change(item, 0)}
                      className="ml-auto rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-rose-700"
                    >
                      Remove<span className="sr-only"> {item.name}</span>
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    {item.quantity} × {rupees(item.price)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
        <div className="flex justify-between text-base font-bold text-slate-900">
          <span>Subtotal</span>
          <span className="tabular-nums">{rupees(subtotal)}</span>
        </div>
        {cart?.eta_minutes != null && items.length > 0 && (
          <div className="flex justify-between text-slate-600">
            <span>Arrives in</span>
            <span>about {cart.eta_minutes} min</span>
          </div>
        )}
        <div>
          <div className="mb-1.5 flex justify-between text-xs text-slate-500">
            <span>Your budget</span>
            <span className="tabular-nums">
              {rupees(subtotal)} of {rupees(budget)}
            </span>
          </div>
          <div
            role="meter"
            aria-label="Budget used"
            aria-valuemin={0}
            aria-valuemax={budget}
            aria-valuenow={Math.min(subtotal, budget)}
            className="h-2 overflow-hidden rounded-full bg-slate-100"
          >
            <div className={`h-full rounded-full transition-all ${over ? "bg-rose-500" : "bg-[#1E7B34]"}`} style={{ width: `${used}%` }} />
          </div>
        </div>
        {over && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">⚠ {rupees(subtotal - budget)} over your usual budget</p>}
        {subtotal > HIGH_VALUE_LIMIT && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Above {rupees(HIGH_VALUE_LIMIT)}, you&apos;ll confirm the exact amount before ordering</p>
        )}
      </div>
    </aside>
  );
}
