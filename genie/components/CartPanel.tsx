import { HIGH_VALUE_LIMIT } from "@/lib/config";
import { rupees } from "@/lib/format";
import type { Cart } from "@/lib/types";

export default function CartPanel({ cart, budget }: { cart: Cart | null; budget: number }) {
  const items = cart?.items ?? [];
  const subtotal = cart?.subtotal ?? 0;
  const used = budget > 0 ? Math.min(100, Math.round((subtotal / budget) * 100)) : 0;
  return (
    <aside className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-base font-semibold text-slate-900">Your cart</h2>
        {cart?.restaurant_name && items.length > 0 && <span className="truncate pl-2 text-xs text-slate-500">{cart.restaurant_name}</span>}
      </div>
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">Your cart is empty. Ask Genie for something tasty.</p>
      ) : (
        <ul className="flex-1 space-y-3 overflow-y-auto">
          {items.map((item) => (
            <li key={item.dish_id} className="rounded-lg border border-slate-100 p-2">
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-medium text-slate-800">
                  {item.quantity} × {item.name}
                </span>
                <span className="tabular-nums text-slate-700">{rupees(item.line_total)}</span>
              </div>
              {item.checks.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {item.checks.map((check) => (
                    <span key={check} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                      {check}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-sm">
        <div className="flex justify-between font-semibold text-slate-900">
          <span>Subtotal</span>
          <span className="tabular-nums">{rupees(subtotal)}</span>
        </div>
        {cart?.eta_minutes != null && items.length > 0 && (
          <div className="flex justify-between text-slate-500">
            <span>Arrives in</span>
            <span>~{cart.eta_minutes} min</span>
          </div>
        )}
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>Budget</span>
            <span className="tabular-nums">
              {rupees(subtotal)} / {rupees(budget)}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full ${subtotal > budget ? "bg-rose-500" : "bg-orange-400"}`} style={{ width: `${used}%` }} />
          </div>
        </div>
        {subtotal > budget && items.length > 0 && <p className="text-xs text-rose-600">Over your default budget.</p>}
        {subtotal > HIGH_VALUE_LIMIT && <p className="text-xs text-amber-700">Above {rupees(HIGH_VALUE_LIMIT)}: needs a second confirmation.</p>}
      </div>
    </aside>
  );
}
