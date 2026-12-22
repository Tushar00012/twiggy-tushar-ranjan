from enum import StrEnum


class Diet(StrEnum):
    VEG = "veg"
    JAIN = "jain"
    EGGETARIAN = "eggetarian"
    NONVEG = "nonveg"


class VegType(StrEnum):
    VEG = "veg"
    EGG = "egg"
    NONVEG = "nonveg"


class OrderStatus(StrEnum):
    PLACED = "PLACED"
    ACCEPTED = "ACCEPTED"
    PREPARING = "PREPARING"
    OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY"
    DELIVERED = "DELIVERED"
    CANCELLED = "CANCELLED"


ORDER_FLOW = [
    OrderStatus.PLACED,
    OrderStatus.ACCEPTED,
    OrderStatus.PREPARING,
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.DELIVERED,
]

CANCELLABLE_STATUSES = {OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING}

ALLERGENS = {"peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"}

HIGH_VALUE_LIMIT = 2000
DEFAULT_BUDGET = 500
CONFIRMATION_TTL_MINUTES = 10
RIDER_SPEED_KMPH = 20

CITY_CENTERS: dict[str, tuple[float, float]] = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Hyderabad": (17.3850, 78.4867),
    "Chennai": (13.0827, 80.2707),
    "Pune": (18.5204, 73.8567),
}

CITY_ALIASES = {
    "bangalore": "Bengaluru",
    "bombay": "Mumbai",
    "new delhi": "Delhi",
    "madras": "Chennai",
    "poona": "Pune",
}


def normalize_city(name: str) -> str:
    key = (name or "").strip().lower()
    for city in CITY_CENTERS:
        if city.lower() == key:
            return city
    if key in CITY_ALIASES:
        return CITY_ALIASES[key]
    raise ValueError(f"city must be one of: {', '.join(CITY_CENTERS)}")
