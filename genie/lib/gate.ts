import type { UIMessage } from "ai";
import { HIGH_VALUE_LIMIT } from "./config";
import { toolPayload } from "./payload";

const AFFIRMATIVE =
  /^(yes|yeah|yea|yep|yup|y|ok|okay|okk|sure|confirm|confirmed|proceed|go ahead|go for it|do it|done|place it|place the order|place order|order it|book it|haan|han|haa|ha|hanji|haanji|ji|ji haan|haan ji|theek hai|thik hai|thik h|bilkul|zaroor|jaroor|pakka|chalega|kar do|kardo|karo|order kar do|order karo|place kar do|chalo)\b/;
const HESITATION =
  /\b(no|not|don't|dont|wait|cancel|change|instead|but|swap|remove|add|make|without|less|more|nahi|nahin|nhi|mat|ruko|aur|badlo|badal|hatao|hata|par|lekin)\b/;
const AFFIRMATIVE_HINDI = /^(हाँ|हां|हा|जी|ठीक है|कर दो|करो|बिल्कुल|ज़रूर|जरूर)/;
const HESITATION_HINDI = /(नहीं|नही|मत|रुको|और|बदल|हटा|लेकिन)/;

export type LatestPreview = {
  confirmationId: string;
  total: number;
  needsHighValueAck: boolean;
  messageIndex: number;
};

export type GateDecision =
  | { allow: true; input: { confirmation_id: string; high_value_ack: boolean } }
  | { allow: false; reason: string };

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
      if (!payload.ok || typeof payload.data.confirmation_id !== "string") continue;
      return {
        confirmationId: payload.data.confirmation_id,
        total: Number(payload.data.total ?? 0),
        needsHighValueAck: Boolean(payload.data.needs_high_value_ack),
        messageIndex: index,
      };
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

export function decidePlaceOrder(messages: UIMessage[], previewedThisTurn: boolean): GateDecision {
  if (previewedThisTurn) {
    return {
      allow: false,
      reason:
        "Blocked by Genie: the preview was created in this turn, so the user has not seen it yet. Show the items, total and ETA, then ask 'Shall I place the order?' and wait for their reply.",
    };
  }
  const preview = findLatestPreview(messages);
  if (!preview) {
    return { allow: false, reason: "Blocked by Genie: call preview_order first, show it to the user and wait for an explicit yes." };
  }
  const last = lastUserMessage(messages);
  const confirmations = confirmationsAfter(messages, preview.messageIndex);
  if (!last || !isAffirmative(messageText(last)) || confirmations < 1) {
    return {
      allow: false,
      reason: "Blocked by Genie: the user has not explicitly said yes to the latest preview. Ask 'Shall I place the order?' and wait.",
    };
  }
  if (preview.needsHighValueAck && confirmations < 2) {
    return {
      allow: false,
      reason: `Blocked by Genie: the total ₹${preview.total} is above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm this amount once more before placing the order.`,
    };
  }
  return {
    allow: true,
    input: { confirmation_id: preview.confirmationId, high_value_ack: preview.needsHighValueAck },
  };
}
