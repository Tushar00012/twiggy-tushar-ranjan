"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HIGH_VALUE_LIMIT } from "./config";
import type { Cart, CartLine } from "./types";

export type Drafts = Record<string, number>;

const SAVE_DELAY_MS = 250;

export function applyDrafts(cart: Cart | null, drafts: Drafts): Cart | null {
  if (!cart || Object.keys(drafts).length === 0) return cart;
  const items = cart.items
    .map((item) => {
      const quantity = drafts[item.dish_id] ?? item.quantity;
      return { ...item, quantity, line_total: item.price * quantity };
    })
    .filter((item) => item.quantity > 0);
  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  return {
    ...cart,
    items,
    subtotal,
    over_budget: subtotal > cart.budget,
    needs_high_value_ack: subtotal > HIGH_VALUE_LIMIT,
  };
}

type SaveResult = { cart: Cart | null; problem: string | null };

async function saveQuantity(item: CartLine, quantity: number): Promise<SaveResult> {
  try {
    const response = await fetch(`/api/cart/items/${encodeURIComponent(item.dish_id)}`, {
      method: quantity === 0 ? "DELETE" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: quantity === 0 ? undefined : JSON.stringify({ quantity }),
    });
    const data = (await response.json().catch(() => null)) as { status?: string; reasons?: string[]; cart?: Cart; detail?: unknown } | null;
    if (!response.ok || !data?.cart) {
      return { cart: null, problem: typeof data?.detail === "string" ? data.detail : `Couldn't update ${item.name}. Try again` };
    }
    const blocked = data.status === "blocked" ? (data.reasons?.[0] ?? `Couldn't update ${item.name}`) : null;
    return { cart: data.cart, problem: blocked };
  } catch {
    return { cart: null, problem: `Couldn't update ${item.name}. Check your connection and try again` };
  }
}

type Job = { item: CartLine; quantity: number };

export function useCartEdits(onSaved: (cart: Cart) => void) {
  const [drafts, setDrafts] = useState<Drafts>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const draftsRef = useRef<Drafts>({});
  const queue = useRef(new Map<string, Job>());
  const timers = useRef(new Map<string, number>());
  const runRef = useRef<Promise<void> | null>(null);
  const pumpRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const itemsRef = useRef(new Map<string, CartLine>());
  const onSavedRef = useRef(onSaved);
  const editsRef = useRef(0);

  useEffect(() => {
    onSavedRef.current = onSaved;
  });

  useEffect(() => {
    const pendingTimers = timers.current;
    return () => pendingTimers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const writeDrafts = useCallback((next: Drafts) => {
    draftsRef.current = next;
    setDrafts(next);
  }, []);

  const settle = useCallback(
    (dishId: string, quantity: number) => {
      if (draftsRef.current[dishId] !== quantity || queue.current.has(dishId) || timers.current.has(dishId)) return false;
      const next = { ...draftsRef.current };
      delete next[dishId];
      writeDrafts(next);
      return true;
    },
    [writeDrafts]
  );

  const pump = useCallback((): Promise<void> => {
    if (runRef.current) return runRef.current;
    const run = (async () => {
      await Promise.resolve();
      while (queue.current.size > 0) {
        const [dishId, job] = queue.current.entries().next().value as [string, Job];
        queue.current.delete(dishId);
        const { cart, problem } = await saveQuantity(job.item, job.quantity);
        if (cart) onSavedRef.current(cart);
        if (settle(dishId, job.quantity) && problem) setError(problem);
      }
    })().finally(() => {
      runRef.current = null;
      if (queue.current.size > 0) void pumpRef.current();
      else setSaving(timers.current.size > 0);
    });
    runRef.current = run;
    return run;
  }, [settle]);
  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  const change = useCallback(
    (item: CartLine, quantity: number) => {
      editsRef.current += 1;
      itemsRef.current.set(item.dish_id, item);
      setError("");
      writeDrafts({ ...draftsRef.current, [item.dish_id]: quantity });
      setSaving(true);
      const existing = timers.current.get(item.dish_id);
      if (existing) window.clearTimeout(existing);
      timers.current.set(
        item.dish_id,
        window.setTimeout(() => {
          timers.current.delete(item.dish_id);
          queue.current.set(item.dish_id, { item, quantity: draftsRef.current[item.dish_id] ?? quantity });
          void pump();
        }, SAVE_DELAY_MS)
      );
    },
    [pump, writeDrafts]
  );

  const flush = useCallback(async () => {
    for (const [dishId, timer] of timers.current) {
      window.clearTimeout(timer);
      const item = itemsRef.current.get(dishId);
      if (item) queue.current.set(dishId, { item, quantity: draftsRef.current[dishId] ?? item.quantity });
    }
    timers.current.clear();
    await pump();
  }, [pump]);

  const editCount = useCallback(() => editsRef.current, []);

  return { drafts, change, error, saving, editCount, flush };
}
