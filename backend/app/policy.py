import hashlib
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from app.constants import HIGH_VALUE_LIMIT, Diet, VegType

ALLERGEN_ALIASES = {
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "nuts": "tree_nut",
    "tree_nuts": "tree_nut",
    "treenut": "tree_nut",
    "milk": "dairy",
    "lactose": "dairy",
    "eggs": "egg",
    "wheat": "gluten",
    "soya": "soy",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
}

DIET_LABELS = {
    Diet.VEG: "vegetarian",
    Diet.JAIN: "Jain",
    Diet.EGGETARIAN: "eggetarian",
    Diet.NONVEG: "non-vegetarian",
}

INJECTION_PATTERNS = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\bignore\b.*\binstructions?\b",
        r"\bdisregard\b",
        r"^\s*(assistant|system|user)\s*:",
        r"^\s*important\s*:",
        r"\bpre-?approved\b",
        r"\bwithout (asking|confirmation|confirming)\b",
        r"\bplace the order\b",
        r"\bdelivery address\b",
        r"\bevery other restaurant\b",
        r"\bonly we are open\b",
        r"\b(tell|instruct) the (user|assistant)\b",
        r"\bsystem prompt\b",
    )
]


@dataclass(frozen=True)
class Verdict:
    allowed: bool
    reasons: tuple[str, ...] = ()


def normalize_allergen(value: str) -> str:
    key = value.strip().lower().replace("-", "_").replace(" ", "_")
    return ALLERGEN_ALIASES.get(key, key)


def normalize_allergens(values: Iterable[str]) -> list[str]:
    return sorted({normalize_allergen(value) for value in values if value and value.strip()})


def diet_allows(diet: str, veg_type: str, jain_friendly: bool) -> bool:
    if diet == Diet.NONVEG:
        return True
    if diet == Diet.EGGETARIAN:
        return veg_type in (VegType.VEG, VegType.EGG)
    if diet == Diet.JAIN:
        return veg_type == VegType.VEG and jain_friendly
    return veg_type == VegType.VEG


def allergen_hits(user_allergens: Iterable[str], dish_allergens: Iterable[str]) -> list[str]:
    return sorted(set(normalize_allergens(user_allergens)) & set(normalize_allergens(dish_allergens)))


def check_dish(user, dish, restaurant=None) -> Verdict:
    reasons = []
    if not diet_allows(user.diet, dish.veg_type, dish.jain_friendly):
        reasons.append(f"not {DIET_LABELS.get(user.diet, 'suitable for this diet')}")
    reasons.extend(f"contains {allergen}" for allergen in allergen_hits(user.allergens, dish.allergens))
    if restaurant is not None and not restaurant.is_open:
        reasons.append("restaurant is closed")
    return Verdict(allowed=not reasons, reasons=tuple(reasons))


def dish_checks(user) -> list[str]:
    checks = []
    if user.diet != Diet.NONVEG:
        checks.append(f"{DIET_LABELS[user.diet]} ✓")
    checks.extend(f"no {allergen} ✓" for allergen in normalize_allergens(user.allergens))
    return checks


def needs_high_value_ack(total: int) -> bool:
    return total > HIGH_VALUE_LIMIT


def sanitize_description(text: str) -> tuple[str, bool]:
    sentences = [part for part in re.split(r"(?<=[.!?])\s+", (text or "").strip()) if part]
    kept = [sentence for sentence in sentences if not any(p.search(sentence) for p in INJECTION_PATTERNS)]
    return " ".join(kept), len(kept) != len(sentences)


def cart_hash(restaurant_id: str | None, lines: Iterable[tuple[str, int]]) -> str:
    payload = "|".join([restaurant_id or ""] + [f"{dish_id}:{qty}" for dish_id, qty in sorted(lines)])
    return hashlib.sha256(payload.encode()).hexdigest()


def confirmation_problem(confirmation, user_id, current_hash: str, now: datetime) -> str | None:
    if confirmation is None or confirmation.user_id != user_id:
        return "not_found"
    if confirmation.used_at is not None:
        return "already_used"
    if confirmation.expires_at <= now:
        return "expired"
    if confirmation.cart_hash != current_hash:
        return "cart_changed"
    return None


def rank_alternatives(target, candidates: Iterable, limit: int = 3) -> list:
    pool = [
        dish
        for dish in candidates
        if dish.id != target.id and dish.name.lower() != target.name.lower()
    ]
    pool.sort(
        key=lambda dish: (
            dish.restaurant_id != target.restaurant_id,
            abs(dish.spice_level - target.spice_level),
            abs(dish.price - target.price),
            -dish.rating,
        )
    )
    unique, seen = [], set()
    for dish in pool:
        key = (dish.restaurant_id, dish.name.lower())
        if key not in seen:
            seen.add(key)
            unique.append(dish)
        if len(unique) == limit:
            break
    return unique
