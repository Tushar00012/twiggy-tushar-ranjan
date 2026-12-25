"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Diet } from "@/lib/types";

export const CITIES = [
  { name: "Bengaluru", region: "Karnataka" },
  { name: "Mumbai", region: "Maharashtra" },
  { name: "Delhi", region: "NCR" },
  { name: "Hyderabad", region: "Telangana" },
  { name: "Chennai", region: "Tamil Nadu" },
  { name: "Pune", region: "Maharashtra" },
];
export const ALLERGENS = [
  { value: "peanut", label: "Peanut" },
  { value: "tree_nut", label: "Tree nuts" },
  { value: "dairy", label: "Dairy" },
  { value: "gluten", label: "Gluten" },
  { value: "soy", label: "Soy" },
  { value: "egg", label: "Egg" },
  { value: "shellfish", label: "Shellfish" },
];
export const DIETS: { value: Diet; label: string; hint: string; icon: string }[] = [
  { value: "veg", label: "Vegetarian", hint: "No meat, fish or egg", icon: "🥦" },
  { value: "jain", label: "Jain", hint: "No root vegetables", icon: "🌿" },
  { value: "eggetarian", label: "Eggetarian", hint: "Veg plus egg", icon: "🥚" },
  { value: "nonveg", label: "Non-veg", hint: "Everything", icon: "🍗" },
];
const BUDGETS = [300, 500, 800, 1200];

export type Preferences = { diet: Diet; allergens: string[]; city: string; budget: number };

const choice =
  "cursor-pointer rounded-xl border border-slate-200 bg-white transition hover:border-[#1E7B34]/50 has-[:checked]:border-[#1E7B34] has-[:checked]:bg-[#EEF7EF] has-[:checked]:text-[#1B5E2B] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[#1E7B34]/20";

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2">
        <span className="block text-sm font-medium text-slate-800">{title}</span>
        {hint && <span className="mt-0.5 block text-sm text-slate-500">{hint}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

function CitySelect({ value, onChange }: { value: string; onChange: (city: string) => void }) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const listboxId = `${baseId}-listbox`;
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const selectedIndex = Math.max(0, CITIES.findIndex((city) => city.name === value));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selectedIndex);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    listRef.current?.scrollIntoView({ block: "nearest" });
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
  });

  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
  };

  const choose = (index: number) => {
    onChange(CITIES[index].name);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        openList();
      }
      return;
    }
    if (event.key === "ArrowDown") setActive((index) => Math.min(CITIES.length - 1, index + 1));
    else if (event.key === "ArrowUp") setActive((index) => Math.max(0, index - 1));
    else if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(CITIES.length - 1);
    else if (event.key === "Enter" || event.key === " ") choose(active);
    else if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
      return;
    } else if (event.key.length === 1) {
      const letter = event.key.toLowerCase();
      const start = (active + 1) % CITIES.length;
      const order = [...CITIES.slice(start), ...CITIES.slice(0, start)];
      const match = order.find((city) => city.name.toLowerCase().startsWith(letter));
      if (match) setActive(CITIES.indexOf(match));
      return;
    } else return;
    event.preventDefault();
  };

  const current = CITIES[selectedIndex];

  return (
    <div ref={rootRef} className="relative">
      <span id={labelId} className="mb-2 block text-sm font-medium text-slate-800">
        Delivery city
      </span>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-labelledby={labelId}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={`flex h-12 w-full items-center gap-3 rounded-xl border bg-white px-4 text-left text-[15px] outline-none transition focus-visible:ring-4 focus-visible:ring-[#1E7B34]/15 ${
          open ? "border-[#1E7B34] ring-4 ring-[#1E7B34]/15" : "border-slate-300 hover:border-slate-400"
        }`}
      >
        <span aria-hidden>📍</span>
        <span className="font-medium text-slate-900">{current.name}</span>
        <span className="text-sm text-slate-500">{current.region}</span>
        <svg aria-hidden viewBox="0 0 20 20" className={`ml-auto h-5 w-5 text-slate-500 transition ${open ? "rotate-180" : ""}`}>
          <path d="M5.5 7.5 10 12l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-72 overflow-y-auto rounded-2xl bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(15,23,42,0.25)] ring-1 ring-black/5"
        >
          {CITIES.map((city, index) => {
            const selected = city.name === value;
            return (
              <li
                key={city.name}
                id={optionId(index)}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] ${index === active ? "bg-[#F1F7F2]" : ""}`}
              >
                <span className={selected ? "font-semibold text-[#1B5E2B]" : "text-slate-800"}>{city.name}</span>
                <span className="text-sm text-slate-500">{city.region}</span>
                {selected && (
                  <svg aria-hidden viewBox="0 0 20 20" className="ml-auto h-5 w-5 text-[#1E7B34]">
                    <path d="m5 10.5 3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function PreferenceFields({ value, onChange, idPrefix }: { value: Preferences; onChange: (next: Preferences) => void; idPrefix: string }) {
  const set = (patch: Partial<Preferences>) => onChange({ ...value, ...patch });
  const budgets = BUDGETS.includes(value.budget) ? BUDGETS : [...BUDGETS, value.budget].sort((a, b) => a - b);
  const toggleAllergen = (allergen: string) =>
    set({ allergens: value.allergens.includes(allergen) ? value.allergens.filter((item) => item !== allergen) : [...value.allergens, allergen] });

  return (
    <div className="space-y-5">
      <Group title="What do you eat?">
        <div className="grid grid-cols-2 gap-2">
          {DIETS.map((item) => (
            <label key={item.value} className={`${choice} flex items-center gap-3 p-3`}>
              <input type="radio" name={`${idPrefix}-diet`} checked={value.diet === item.value} onChange={() => set({ diet: item.value })} className="sr-only" />
              <span aria-hidden className="text-2xl">
                {item.icon}
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">{item.label}</span>
                <span className="block text-xs text-slate-500">{item.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </Group>

      <Group title="Any allergies?" hint="Genie will never add dishes that contain these. Skip if none.">
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((item) => {
            const on = value.allergens.includes(item.value);
            return (
              <label
                key={item.value}
                className="cursor-pointer rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm text-slate-700 transition hover:border-rose-300 has-[:checked]:border-rose-400 has-[:checked]:bg-rose-50 has-[:checked]:text-rose-800 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-rose-200"
              >
                <input type="checkbox" checked={on} onChange={() => toggleAllergen(item.value)} className="sr-only" />
                {on && <span aria-hidden>✕ </span>}
                {item.label}
              </label>
            );
          })}
        </div>
      </Group>

      <CitySelect value={value.city} onChange={(city) => set({ city })} />

      <Group title="Usual budget per order" hint="Genie keeps suggestions within it. You can still go over.">
        <div className={`grid gap-2 ${budgets.length > 4 ? "grid-cols-5" : "grid-cols-4"}`}>
          {budgets.map((amount) => (
            <label key={amount} className={`${choice} py-2.5 text-center text-sm font-semibold text-slate-700`}>
              <input type="radio" name={`${idPrefix}-budget`} checked={value.budget === amount} onChange={() => set({ budget: amount })} className="sr-only" />₹{amount}
            </label>
          ))}
        </div>
      </Group>
    </div>
  );
}
