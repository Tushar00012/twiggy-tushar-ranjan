import type { UIMessage } from "ai";
import { rupees } from "./format";
import { toolPayload, type ToolPayload } from "./payload";
import type { Cart, Order, OrderSummary, Preview } from "./types";

export type ToolPart = Extract<UIMessage["parts"][number], { type: "dynamic-tool" }>;

export type ToolTone = "running" | "ok" | "blocked" | "error";

export type ToolView = { tone: ToolTone; summary: string; payload: ToolPayload | null };

const LABELS: Record<string, string> = {
  search_restaurants: "Search restaurants",
  get_menu: "Get menu",
  get_suggestions: "Ideas for now",
  get_usual_order: "Your usual",
  add_to_cart: "Update cart",
  view_cart: "View cart",
  preview_order: "Preview order",
  place_order: "Place order",
  track_order: "Track order",
  cancel_order: "Cancel order",
};

export const EMPTY_CART: Cart = {
  restaurant_id: null,
  restaurant_name: null,
  items: [],
  subtotal: 0,
  eta_minutes: null,
  budget: 0,
  over_budget: false,
  needs_high_value_ack: false,
};

export function toolLabel(name: string): string {
  return LABELS[name] ?? name;
}

type Data = Record<string, unknown>;

function summarize(name: string, data: Data): { tone: ToolTone; summary: string } {
  switch (name) {
    case "search_restaurants": {
      const results = (data.results as unknown[]) ?? [];
      const blocked = (data.blocked_matches as unknown[]) ?? [];
      const parts = [`${results.length} restaurant${results.length === 1 ? "" : "s"}`];
      if (blocked.length) parts.push(`${blocked.length} unsafe match${blocked.length === 1 ? "" : "es"} hidden`);
      return { tone: "ok", summary: parts.join(" · ") };
    }
    case "get_usual_order": {
      if (!data.found) return { tone: "ok", summary: "No usual yet" };
      const items = (data.items as { allowed: boolean }[]) ?? [];
      const kept = items.filter((item) => item.allowed).length;
      const left = items.length - kept;
      const place = String(data.restaurant_name ?? "");
      if (!data.restaurant_open) return { tone: "ok", summary: `${place} · closed now` };
      return {
        tone: "ok",
        summary: `${place} · ${kept} item${kept === 1 ? "" : "s"} · ₹${data.total}${left ? ` · ${left} left out` : ""}`,
      };
    }
    case "get_suggestions": {
      const context = (data.context as { headline?: string }) ?? {};
      const picks = (data.picks as unknown[]) ?? [];
      return { tone: "ok", summary: `${context.headline ?? "Ideas"} · ${picks.length} pick${picks.length === 1 ? "" : "s"}` };
    }
    case "get_menu": {
      const dishes = (data.dishes as { allowed: boolean }[]) ?? [];
      const safe = dishes.filter((dish) => dish.allowed).length;
      return { tone: "ok", summary: `${data.name} · ${safe}/${dishes.length} dishes safe${data.is_open === false ? " · closed" : ""}` };
    }
    case "add_to_cart": {
      if (data.status === "blocked") {
        return { tone: "blocked", summary: `Blocked: ${((data.reasons as string[]) ?? []).join(", ")}` };
      }
      const cart = data.cart as Cart | undefined;
      return { tone: "ok", summary: `${data.status} · subtotal ${rupees(cart?.subtotal ?? 0)}` };
    }
    case "view_cart": {
      const cart = data as unknown as Cart;
      return { tone: "ok", summary: `${cart.items?.length ?? 0} item(s) · ${rupees(cart.subtotal ?? 0)}` };
    }
    case "preview_order": {
      const preview = data as unknown as Preview;
      const flag = preview.needs_high_value_ack ? " · needs 2nd confirmation" : "";
      return { tone: "ok", summary: `${rupees(preview.total)} · ~${preview.eta_minutes} min${flag}` };
    }
    case "place_order":
    case "track_order":
    case "cancel_order": {
      const order = data as unknown as Order;
      return { tone: "ok", summary: `${order.status} · #${String(order.order_id).slice(0, 8)}` };
    }
    default:
      return { tone: "ok", summary: "done" };
  }
}

export function viewTool(part: ToolPart): ToolView {
  if (part.state === "input-streaming" || part.state === "input-available") {
    return { tone: "running", summary: "running…", payload: null };
  }
  if (part.state === "output-error") {
    const blocked = part.errorText?.startsWith("Blocked by Genie");
    return { tone: blocked ? "blocked" : "error", summary: part.errorText ?? "failed", payload: null };
  }
  if (part.state !== "output-available") {
    return { tone: "error", summary: "not run", payload: null };
  }
  const payload = toolPayload(part.output);
  if (!payload.ok) {
    return { tone: payload.code === "not_found" ? "error" : "blocked", summary: payload.error, payload };
  }
  return { ...summarize(part.toolName, payload.data), payload };
}

export function cartFromPart(part: ToolPart): Cart | null {
  if (part.state !== "output-available") return null;
  const payload = toolPayload(part.output);
  if (!payload.ok) return null;
  if (part.toolName === "view_cart") return payload.data as unknown as Cart;
  if (part.toolName === "add_to_cart" || part.toolName === "preview_order") return (payload.data.cart as Cart) ?? null;
  if (part.toolName === "place_order") return EMPTY_CART;
  return null;
}

export function latestCartUpdate(messages: UIMessage[]): { id: string; cart: Cart } | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const parts = messages[i].parts;
    for (let j = parts.length - 1; j >= 0; j -= 1) {
      const part = parts[j];
      if (part.type !== "dynamic-tool") continue;
      const cart = cartFromPart(part);
      if (cart) return { id: part.toolCallId, cart };
    }
  }
  return null;
}

export function latestCart(messages: UIMessage[]): Cart | null {
  return latestCartUpdate(messages)?.cart ?? null;
}

export function summaryFrom(part: ToolPart, address: string): OrderSummary | null {
  if (part.toolName !== "add_to_cart" && part.toolName !== "preview_order") return null;
  const cart = cartFromPart(part);
  if (!cart || cart.items.length === 0) return null;
  const preview = part.toolName === "preview_order" ? (toolPayload(part.output) as { ok: true; data: Partial<Preview> }).data : {};
  return {
    cart,
    total: preview.total ?? cart.subtotal,
    eta_minutes: preview.eta_minutes ?? cart.eta_minutes ?? 0,
    delivery_address: preview.delivery_address ?? address,
    needs_high_value_ack: preview.needs_high_value_ack ?? cart.needs_high_value_ack,
  };
}

export function lastCartPartIndex(parts: UIMessage["parts"]): number {
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index];
    if (part.type === "dynamic-tool" && cartFromPart(part)) return index;
  }
  return -1;
}

export function orderFrom(part: ToolPart): Order | null {
  if (part.toolName !== "place_order" || part.state !== "output-available") return null;
  const payload = toolPayload(part.output);
  return payload.ok && typeof payload.data.order_id === "string" ? (payload.data as unknown as Order) : null;
}
