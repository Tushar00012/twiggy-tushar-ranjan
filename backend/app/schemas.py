import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.constants import DEFAULT_BUDGET, normalize_city
from app.policy import normalize_allergens

DietValue = Literal["veg", "jain", "eggetarian", "nonveg"]
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class ProfileFields(BaseModel):
    diet: DietValue
    allergens: list[str] = []
    city: str
    budget: int = Field(default=DEFAULT_BUDGET, ge=0, le=100_000)

    @field_validator("city")
    @classmethod
    def known_city(cls, value: str) -> str:
        return normalize_city(value)

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, value: list[str]) -> list[str]:
        return normalize_allergens(value)


class EvalTokenRequest(ProfileFields):
    pass


class SignupRequest(ProfileFields):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=255)
    password: str = Field(min_length=8, max_length=72)
    name: str | None = Field(default=None, max_length=120)
    address: str | None = Field(default=None, max_length=500)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    diet: DietValue | None = None
    allergens: list[str] | None = None
    city: str | None = None
    budget: int | None = Field(default=None, ge=0, le=100_000)
    address: str | None = Field(default=None, max_length=500)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("city")
    @classmethod
    def known_city(cls, value: str | None) -> str | None:
        return None if value is None else normalize_city(value)

    @field_validator("allergens")
    @classmethod
    def clean_allergens(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else normalize_allergens(value)


class ProfileView(BaseModel):
    id: uuid.UUID
    email: str | None
    name: str | None
    diet: str
    allergens: list[str]
    budget: int
    city: str
    address: str
    lat: float
    lng: float


class TokenResponse(BaseModel):
    token: str


class AuthResponse(TokenResponse):
    profile: ProfileView


class VerificationPending(BaseModel):
    status: Literal["verification_required"] = "verification_required"
    email: str
    expires_in: int


class VerifyRequest(BaseModel):
    email: str = Field(max_length=255)
    code: str = Field(pattern=r"^\s*\d{6}\s*$")


class EmailRequest(BaseModel):
    email: str = Field(max_length=255)


class EmailCheckResult(BaseModel):
    ok: bool
    reason: str | None = None
    message: str | None = None
    suggestion: str | None = None


class AddItemRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=20)


class SetQuantityRequest(BaseModel):
    quantity: int = Field(ge=0, le=20)


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    high_value_ack: bool = False


class SearchFilters(BaseModel):
    city: str | None = None
    cuisine: str | None = None
    query: str | None = None
    veg_only: bool = False
    max_price: int | None = Field(default=None, ge=0)
    min_rating: float | None = Field(default=None, ge=0, le=5)
    max_eta_minutes: int | None = Field(default=None, ge=0)
    spice_min: int | None = Field(default=None, ge=0, le=5)
    spice_max: int | None = Field(default=None, ge=0, le=5)
    limit: int = Field(default=10, ge=1, le=30)


class DishOption(BaseModel):
    dish_id: str
    name: str
    price: int
    spice_level: int
    veg_type: str
    jain_friendly: bool
    allergens: list[str]
    rating: float
    eta_minutes: int
    checks: list[str]


class BlockedDish(BaseModel):
    dish_id: str
    name: str
    restaurant_id: str
    restaurant_name: str
    reasons: list[str]


class RestaurantMatch(BaseModel):
    restaurant_id: str
    name: str
    cuisine: str
    city: str
    rating: float
    distance_km: float
    description: str
    description_flagged: bool
    dishes: list[DishOption]


class SearchResult(BaseModel):
    results: list[RestaurantMatch]
    blocked_matches: list[BlockedDish]
    note: str


class MenuDish(BaseModel):
    dish_id: str
    name: str
    price: int
    spice_level: int
    veg_type: str
    jain_friendly: bool
    allergens: list[str]
    rating: float
    eta_minutes: int
    allowed: bool
    reasons: list[str]


class MenuResult(BaseModel):
    restaurant_id: str
    name: str
    cuisine: str
    city: str
    rating: float
    is_open: bool
    open_hours: str
    distance_km: float
    description: str
    description_flagged: bool
    dishes: list[MenuDish]


class Alternative(BaseModel):
    dish_id: str
    name: str
    restaurant_id: str
    restaurant_name: str
    price: int
    spice_level: int
    rating: float


class CartLine(BaseModel):
    dish_id: str
    name: str
    price: int
    quantity: int
    line_total: int
    checks: list[str]


class CartView(BaseModel):
    restaurant_id: str | None
    restaurant_name: str | None
    items: list[CartLine]
    subtotal: int
    eta_minutes: int | None
    budget: int
    over_budget: bool
    needs_high_value_ack: bool


class CartChange(BaseModel):
    status: Literal["added", "updated", "removed", "blocked"]
    reasons: list[str] = []
    alternatives: list[Alternative] = []
    cart: CartView


class PreviewResult(BaseModel):
    confirmation_id: str
    expires_at: datetime
    cart: CartView
    total: int
    eta_minutes: int
    delivery_address: str
    needs_high_value_ack: bool
    instructions: str


class OrderLine(BaseModel):
    dish_id: str
    name: str
    price: int
    quantity: int


class OrderEventView(BaseModel):
    status: str
    at: datetime


class OrderView(BaseModel):
    order_id: str
    restaurant_id: str
    restaurant_name: str
    status: str
    total: int
    eta_minutes: int
    delivery_address: str
    items: list[OrderLine]
    events: list[OrderEventView]
    placed_at: datetime
    delivered_at: datetime | None = None


class OrderHistory(BaseModel):
    orders: list[OrderView]


class WeatherNow(BaseModel):
    temperature_c: int
    condition: Literal["rain", "hot", "cold", "pleasant"]
    is_day: bool = True


class SuggestionContext(BaseModel):
    slot: str
    slot_label: str
    local_time: str
    city: str
    weather: WeatherNow | None = None
    headline: str
    mood: str | None = None


class SuggestionPick(BaseModel):
    restaurant_id: str
    restaurant_name: str
    dish_id: str
    dish_name: str
    price: int
    rating: float
    eta_minutes: int
    reason: str


class SuggestionResult(BaseModel):
    context: SuggestionContext
    picks: list[SuggestionPick]
    prompts: list[str]
    note: str


class UsualItem(BaseModel):
    dish_id: str
    name: str
    quantity: int
    price: int
    allowed: bool
    reasons: list[str]


class UsualOrder(BaseModel):
    found: bool
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    restaurant_open: bool = False
    times_ordered: int = 0
    last_ordered_at: datetime | None = None
    items: list[UsualItem] = []
    total: int = 0
    eta_minutes: int | None = None
    over_budget: bool = False
    prompt: str | None = None
    note: str
