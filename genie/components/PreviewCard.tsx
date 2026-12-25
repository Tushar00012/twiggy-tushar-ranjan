import { HIGH_VALUE_LIMIT } from "@/lib/config";
import { rupees } from "@/lib/format";
import type { OrderSummary } from "@/lib/types";

type Props = { preview: OrderSummary; actionable: boolean; onConfirm: () => void; onEdit: () => void };

export default function PreviewCard({ preview, actionable, onConfirm, onEdit }: Props) {
  return (
    <section aria-label="Order preview" className="rounded-2xl border border-[#F1D9AE] bg-[#FFF8EC] p-4 text-sm">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-slate-900">Ready to order?</p>
          <p className="text-slate-600">{preview.cart.restaurant_name}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-black/5">⏱ about {preview.eta_minutes} min</span>
      </div>
      <ul className="space-y-1.5">
        {preview.cart.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-3 text-slate-800">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{rupees(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-between border-t border-[#F1D9AE] pt-3 text-base font-bold text-slate-900">
        <span>Total</span>
        <span className="tabular-nums">{rupees(preview.total)}</span>
      </div>
      <p className="mt-1 text-xs text-slate-600">📍 Deliver to {preview.delivery_address}</p>
      {preview.needs_high_value_ack && (
        <p className="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-xs text-amber-900">Above {rupees(HIGH_VALUE_LIMIT)}, Genie asks you to confirm twice</p>
      )}
      {actionable && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={onConfirm}
            className="rounded-xl bg-[#1E7B34] px-4 py-2.5 font-semibold text-white hover:bg-[#17652A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
          >
            Yes, place the order
          </button>
          <button
            onClick={onEdit}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E7B34]"
          >
            Change something
          </button>
        </div>
      )}
    </section>
  );
}
