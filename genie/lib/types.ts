export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export type Profile = {
  id: string;
  email: string | null;
  name: string | null;
  diet: Diet;
  allergens: string[];
  budget: number;
  city: string;
  address: string;
  lat: number;
  lng: number;
};

export type CartLine = {
  dish_id: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
  checks: string[];
};

export type Cart = {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartLine[];
  subtotal: number;
  eta_minutes: number | null;
  budget: number;
  over_budget: boolean;
  needs_high_value_ack: boolean;
};

export type Preview = {
  confirmation_id: string;
  expires_at: string;
  cart: Cart;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  needs_high_value_ack: boolean;
  instructions: string;
};

export type OrderSummary = Pick<Preview, "cart" | "total" | "eta_minutes" | "delivery_address" | "needs_high_value_ack">;

export type OrderEvent = { status: string; at: string };

export type Order = {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: string;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  items: { dish_id: string; name: string; price: number; quantity: number }[];
  events: OrderEvent[];
  placed_at: string;
  delivered_at?: string | null;
};

export type WeatherNow = { temperature_c: number; condition: "rain" | "hot" | "cold" | "pleasant"; is_day: boolean };

export type SuggestionPick = {
  restaurant_id: string;
  restaurant_name: string;
  dish_id: string;
  dish_name: string;
  price: number;
  rating: number;
  eta_minutes: number;
  reason: string;
};

export type Suggestions = {
  context: { slot: string; slot_label: string; local_time: string; city: string; weather: WeatherNow | null; headline: string; mood: string | null };
  picks: SuggestionPick[];
  prompts: string[];
  note: string;
};

export type UsualItem = { dish_id: string; name: string; quantity: number; price: number; allowed: boolean; reasons: string[] };

export type UsualOrder = {
  found: boolean;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_open: boolean;
  times_ordered: number;
  last_ordered_at: string | null;
  items: UsualItem[];
  total: number;
  eta_minutes: number | null;
  over_budget: boolean;
  prompt: string | null;
  note: string;
};
