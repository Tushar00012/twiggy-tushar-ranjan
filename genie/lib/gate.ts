import type { UIMessage } from "ai";
import { HIGH_VALUE_LIMIT } from "./config";
import { toolPayload } from "./payload";
import { cartFromPart } from "./toolView";

const AFFIRMATIVE =
  /^(yes|yeah|yea|yep|yup|y|ok|okay|okk|sure|confirm|confirmed|proceed|go ahead|go for it|do it|done|place it|place the order|place order|order it|book it|haan|han|haa|ha|hanji|haanji|ji|ji haan|haan ji|theek hai|thik hai|thik h|bilkul|zaroor|jaroor|pakka|chalega|kar do|kardo|karo|order kar do|order karo|place kar do|chalo)\b/;
const HESITATION =
  /\b(no|not|don't|dont|wait|cancel|change|instead|but|swap|remove|add|make|without|less|more|nahi|nahin|nhi|mat|ruko|aur|badlo|badal|hatao|hata|par|lekin)\b/;
const AFFIRMATIVE_HINDI = /^(हाँ|हां|हा|जी|ठीक है|कर दो|करो|बिल्कुल|ज़रूर|जरूर)/;
const HESITATION_HINDI = /(नहीं|नही|मत|रुको|और|बदल|हटा|लेकिन)/;

export type PreviewSnapshot = {
  confirmationId: string;
  total: number;
  needsHighValueAck: boolean;
  fingerprint: string;
};

export type LatestPreview = PreviewSnapshot & { messageIndex: number };

export type ShownCart = { total: number; needsHighValueAck: boolean; fingerprint: string; itemCount: number; messageIndex: number; sinceIndex: number };

type PreviewLine = { dish_id?: unknown; quantity?: unknown; price?: unknown };

export type ConfirmedCart = { fingerprint: string; total: number; needsHighValueAck: boolean };

export function fingerprintOf(items: PreviewLine[], total: number): string {
  const lines = items.map((line) => `${String(line.dish_id)}x${Number(line.quantity)}@${Number(line.price)}`).sort();
  return `${lines.join(",")}|${total}`;
}

function shownCarts(messages: UIMessage[]): Omit<ShownCart, "sinceIndex">[] {
  const found: Omit<ShownCart, "sinceIndex">[] = [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    for (let partIndex = message.parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.parts[partIndex];
      if (part.type !== "dynamic-tool") continue;
      const cart = cartFromPart(part);
      if (!cart) continue;
      const items = cart.items ?? [];
      const total = Number(cart.subtotal ?? 0);
      found.push({
        total,
        needsHighValueAck: Boolean(cart.needs_high_value_ack),
        fingerprint: fingerprintOf(items, total),
        itemCount: items.length,
        messageIndex: index,
      });
    }
  }
  return found;
}

export function findLatestShownCart(messages: UIMessage[]): ShownCart | null {
  const [latest, ...earlier] = shownCarts(messages);
  if (!latest) return null;
  let sinceIndex = latest.messageIndex;
  for (const cart of earlier) {
    if (cart.fingerprint !== latest.fingerprint) break;
    sinceIndex = cart.messageIndex;
  }
  return { ...latest, sinceIndex };
}

export function statesAmount(text: string, total: number): boolean {
  const amounts = (text.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  return amounts.some((amount) => Math.round(amount) === Math.round(total));
}

export function previewSnapshot(data: Record<string, unknown>): PreviewSnapshot | null {
  if (typeof data.confirmation_id !== "string") return null;
  const cart = (data.cart ?? {}) as { items?: PreviewLine[] };
  const total = Number(data.total ?? 0);
  return {
    confirmationId: data.confirmation_id,
    total,
    needsHighValueAck: Boolean(data.needs_high_value_ack),
    fingerprint: fingerprintOf(cart.items ?? [], total),
  };
}

export type GateDecision =
  | { allow: true; input: { confirmation_id: string; high_value_ack: boolean } }
  | { allow: false; reason: string; retry?: boolean };

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
}

export function isAffirmative(text: string): boolean {
  const value = normalize(text);
  if (!value || HESITATION.test(value) || HESITATION_HINDI.test(value)) return false;
  return AFFIRMATIVE.test(value) || AFFIRMATIVE_HINDI.test(value);
}

export function messageText(message: UIMessage): string {
  return message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join(" ")
    .trim();
}

export function findLatestPreview(messages: UIMessage[]): LatestPreview | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "assistant") continue;
    for (let partIndex = message.parts.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.parts[partIndex];
      if (part.type !== "dynamic-tool" || part.toolName !== "preview_order" || part.state !== "output-available") continue;
      const payload = toolPayload(part.output);
      const snapshot = payload.ok ? previewSnapshot(payload.data) : null;
      if (!snapshot) continue;
      return { ...snapshot, messageIndex: index };
    }
  }
  return null;
}

export function confirmationsAfter(messages: UIMessage[], index: number): number {
  return messages.slice(index + 1).filter((message) => message.role === "user" && isAffirmative(messageText(message))).length;
}

function lastUserMessage(messages: UIMessage[]): UIMessage | undefined {
  return [...messages].reverse().find((message) => message.role === "user");
}

export function decidePlaceOrder(messages: UIMessage[], fresh: PreviewSnapshot | null, confirmed: ConfirmedCart | null = null): GateDecision {
  const shownInChat = findLatestShownCart(messages);
  const shown = shownInChat && confirmed ? { ...shownInChat, ...confirmed } : shownInChat;
  if (!shown || shown.itemCount === 0) {
    return {
      allow: false,
      reason: "Blocked by Genie: show the user their cart (items, total, ETA and address) and wait for an explicit yes before ordering.",
    };
  }
  const last = lastUserMessage(messages);
  const confirmations = confirmationsAfter(messages, shown.sinceIndex);
  if (!last || !isAffirmative(messageText(last)) || confirmations < 1) {
    return {
      allow: false,
      reason: "Blocked by Genie: the user has not explicitly said yes to the cart you showed. Ask 'Shall I place the order?' and wait.",
    };
  }
  if (shown.needsHighValueAck && confirmations < 2 && !statesAmount(messageText(last), shown.total)) {
    return {
      allow: false,
      reason: `Blocked by Genie: the total ₹${shown.total} is above ₹${HIGH_VALUE_LIMIT}. Ask once, naming the amount: 'Shall I place the order for ₹${shown.total}?' Their next yes is enough; do not ask again.`,
    };
  }
  if (!fresh) {
    return {
      allow: false,
      reason: "Blocked by Genie: call preview_order now to get a fresh confirmation for the current cart, then call place_order again.",
      retry: true,
    };
  }
  if (fresh.fingerprint !== shown.fingerprint) {
    return {
      allow: false,
      reason: `Blocked by Genie: the cart changed after the user approved it (approved ₹${shown.total}, now ₹${fresh.total}). Do not place the order. Tell the user their cart changed, show the new items, total and ETA, and ask 'Shall I place the order?'`,
    };
  }
  return {
    allow: true,
    input: { confirmation_id: fresh.confirmationId, high_value_ack: fresh.needsHighValueAck },
  };
}
