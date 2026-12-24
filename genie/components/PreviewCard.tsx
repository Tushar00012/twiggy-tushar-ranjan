import { HIGH_VALUE_LIMIT } from "@/lib/config";
import { rupees } from "@/lib/format";
import type { Preview } from "@/lib/types";

type Props = { preview: Preview; actionable: boolean; onConfirm: () => void; onEdit: () => void };

export default function PreviewCard({ preview, actionable, onConfirm, onEdit }: Props) {
  return (
    <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-4 text-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-900">Order preview · {preview.cart.restaurant_name}</span>
        <span className="shrink-0 text-xs text-slate-500">~{preview.eta_minutes} min</span>
      </div>
      <ul className="mb-3 space-y-1">
        {preview.cart.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-3">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{rupees(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-orange-200 pt-2 font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{rupees(preview.total)}</span>
      </div>
      <div className="mt-1 text-xs text-slate-500">Deliver to {preview.delivery_address}</div>
      {preview.needs_high_value_ack && (
        <div className="mt-2 rounded-md bg-amber-100 px-2 py-1 text-xs text-amber-900">
          Above {rupees(HIGH_VALUE_LIMIT)}: Genie will ask you to confirm twice.
        </div>
      )}
      {actionable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={onConfirm} className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white hover:bg-orange-600">
            Yes, place the order
          </button>
          <button onClick={onEdit} className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">
            Change something
          </button>
        </div>
      )}
    </div>
  );
}
