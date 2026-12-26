import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import utc_now
from app.commerce.catalog import dishes_by_restaurant, distance_km
from app.config import get_settings
from app.db.models import Restaurant, User
from app.eta import delivery_eta_minutes
from app.policy import check_dish
from app.schemas import SuggestionContext, SuggestionPick, SuggestionResult, WeatherNow

log = logging.getLogger(__name__)

INDIA = ZoneInfo("Asia/Kolkata")
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
WEATHER_TTL_SECONDS = 20 * 60
MAX_PICKS = 4
QUICK_PREP_MINUTES = 15

RAIN_CODES = {51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 97, 99}
HOT_C = 32.0
COLD_C = 18.0


@dataclass(frozen=True)
class Slot:
    key: str
    label: str
    part_of_day: str
    dishes: frozenset[str]


SLOTS = {
    "late_night": Slot("late_night", "Late night", "night", frozenset({"Chicken Kathi Roll", "Egg Fried Rice", "Veg Hakka Noodles", "Vada Pav", "Gulab Jamun", "Chocolate Brownie", "Schezwan Fried Rice"})),
    "breakfast": Slot("breakfast", "Breakfast", "morning", frozenset({"Idli Sambar", "Masala Dosa", "Mysore Masala Dosa", "Medu Vada", "Rava Upma", "Aloo Paratha", "Lemon Rice"})),
    "lunch": Slot("lunch", "Lunch", "afternoon", frozenset({"Veg Thali", "Dal Makhani", "Veg Dum Biryani", "Hyderabadi Chicken Biryani", "Chole Bhature", "Paneer Butter Masala", "Kadai Paneer", "Butter Chicken", "Jeera Rice", "Lemon Rice", "Millet Khichdi"})),
    "snacks": Slot("snacks", "Evening snacks", "evening", frozenset({"Pani Puri", "Bhel Puri", "Vada Pav", "Pav Bhaji", "Dabeli", "Sprouts Chaat", "Medu Vada", "Chilli Paneer", "Veg Manchurian", "Chicken Kathi Roll"})),
    "dinner": Slot("dinner", "Dinner", "evening", frozenset({"Veg Dum Biryani", "Paneer Biryani", "Mutton Biryani", "Hyderabadi Chicken Biryani", "Dal Makhani", "Paneer Butter Masala", "Butter Chicken", "Rogan Josh", "Veg Hakka Noodles", "Schezwan Fried Rice", "Fish Fry", "Prawn Curry"})),
}

WEATHER_DISHES = {
    "rain": frozenset({"Vada Pav", "Medu Vada", "Pav Bhaji", "Chilli Paneer", "Veg Manchurian", "Masala Dosa", "Chole Bhature", "Dal Makhani", "Kung Pao Chicken", "Fish Fry"}),
    "hot": frozenset({"Quinoa Salad", "Paneer Tikka Salad", "Sprouts Chaat", "Lemon Rice", "Fruit Custard", "Rasmalai", "Bhel Puri", "Grilled Chicken Bowl", "Idli Sambar"}),
    "cold": frozenset({"Dal Makhani", "Rogan Josh", "Mutton Biryani", "Aloo Paratha", "Butter Chicken", "Gulab Jamun", "Millet Khichdi", "Chole Bhature", "Paneer Butter Masala"}),
}

WEATHER_LABELS = {
    "rain": ("🌧️", "Rainy", "Good for the rain", "warm, crispy comfort food for the rain"),
    "hot": ("☀️", "Hot", "Cooling for the heat", "something light and cooling for the heat"),
    "cold": ("🧣", "Chilly", "Warming for the chill", "something warm and hearty for the chill"),
}

_weather_cache: dict[tuple[float, float], tuple[float, WeatherNow | None]] = {}


def base_name(dish_name: str) -> str:
    return re.sub(r"\s*\(.*\)$", "", dish_name).strip()


def slot_for(moment: datetime) -> Slot:
    hour = moment.astimezone(INDIA).hour
    if hour < 5 or hour >= 23:
        return SLOTS["late_night"]
    if hour < 11:
        return SLOTS["breakfast"]
    if hour < 16:
        return SLOTS["lunch"]
    if hour < 19:
        return SLOTS["snacks"]
    return SLOTS["dinner"]


def classify(temperature_c: float, weather_code: int, rain_mm: float) -> str:
    if weather_code in RAIN_CODES or rain_mm > 0.1:
        return "rain"
    if temperature_c >= HOT_C:
        return "hot"
    if temperature_c <= COLD_C:
        return "cold"
    return "pleasant"


async def fetch_weather(lat: float, lng: float, client: httpx.AsyncClient | None = None) -> WeatherNow | None:
    key = (round(lat, 1), round(lng, 1))
    cached = _weather_cache.get(key)
    if cached and time.monotonic() - cached[0] < WEATHER_TTL_SECONDS:
        return cached[1]
    params = {"latitude": lat, "longitude": lng, "current": "temperature_2m,precipitation,rain,weather_code,is_day", "timezone": "auto"}
    weather: WeatherNow | None = None
    try:
        http = client or httpx.AsyncClient(timeout=3.0)
        try:
            response = await http.get(WEATHER_URL, params=params)
            response.raise_for_status()
            current = response.json()["current"]
        finally:
            if client is None:
                await http.aclose()
        temperature = float(current["temperature_2m"])
        code = int(current.get("weather_code") or 0)
        rain = float(current.get("rain") or current.get("precipitation") or 0)
        weather = WeatherNow(temperature_c=round(temperature), condition=classify(temperature, code, rain), is_day=bool(current.get("is_day", 1)))
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
        log.warning("Weather lookup failed, suggesting by time only: %s", error)
    _weather_cache[key] = (time.monotonic(), weather)
    return weather


def headline(slot: Slot, weather: WeatherNow | None, city: str) -> str:
    if weather and weather.condition in WEATHER_LABELS:
        emoji, word, _, _ = WEATHER_LABELS[weather.condition]
        return f"{emoji} {word} {slot.part_of_day} in {city} · {weather.temperature_c}°C"
    suffix = f" · {weather.temperature_c}°C" if weather else ""
    if slot.key == "late_night":
        return f"🌙 Late night in {city}{suffix}"
    return f"🍽️ {slot.label} time in {city}{suffix}"


def reason_for(name: str, slot: Slot, weather: WeatherNow | None) -> str:
    if weather and name in WEATHER_DISHES.get(weather.condition, ()):
        return WEATHER_LABELS[weather.condition][2]
    if name in slot.dishes:
        label = slot.label.lower()
        return f"{'An' if label[0] in 'aeiou' else 'A'} {label} favourite"
    return "Top rated near you"


async def suggest(
    session: AsyncSession,
    user: User,
    now: datetime | None = None,
    weather: WeatherNow | None = None,
    use_weather: bool = True,
) -> SuggestionResult:
    moment = now or utc_now()
    slot = slot_for(moment)
    if use_weather and weather is None and get_settings().weather_enabled:
        weather = await fetch_weather(user.lat, user.lng)
    weather_dishes = WEATHER_DISHES.get(weather.condition, frozenset()) if weather else frozenset()

    restaurants = list(
        await session.scalars(
            select(Restaurant).where(func.lower(Restaurant.city) == user.city.lower(), Restaurant.is_open.is_(True))
        )
    )
    dishes = await dishes_by_restaurant(session, [restaurant.id for restaurant in restaurants])
    scored: list[tuple[float, SuggestionPick]] = []
    for restaurant in restaurants:
        distance = distance_km(user, restaurant)
        for dish in dishes[restaurant.id]:
            name = base_name(dish.name)
            fits = name in slot.dishes or name in weather_dishes
            if not fits or dish.price > user.budget or not check_dish(user, dish, restaurant).allowed:
                continue
            score = dish.rating + (2 if name in slot.dishes else 0) + (2.5 if name in weather_dishes else 0)
            if slot.key == "late_night" and dish.prep_minutes <= QUICK_PREP_MINUTES:
                score += 1
            eta = delivery_eta_minutes(dish.prep_minutes, distance)
            pick = SuggestionPick(
                restaurant_id=restaurant.id,
                restaurant_name=restaurant.name,
                dish_id=dish.id,
                dish_name=dish.name,
                price=dish.price,
                rating=dish.rating,
                eta_minutes=eta,
                reason=reason_for(name, slot, weather),
            )
            scored.append((score - eta / 100, pick))

    scored.sort(key=lambda item: -item[0])
    picks: list[SuggestionPick] = []
    seen: set[str] = set()
    for _, pick in scored:
        name = base_name(pick.dish_name)
        if name not in seen:
            seen.add(name)
            picks.append(pick)
        if len(picks) == MAX_PICKS:
            break

    context = SuggestionContext(
        slot=slot.key,
        slot_label=slot.label,
        local_time=moment.astimezone(INDIA).strftime("%I:%M %p").lstrip("0").lower(),
        city=user.city,
        weather=weather,
        headline=headline(slot, weather, user.city),
        mood=WEATHER_LABELS[weather.condition][3] if weather and weather.condition in WEATHER_LABELS else None,
    )
    return SuggestionResult(
        context=context,
        picks=picks,
        prompts=[f"{base_name(pick.dish_name)} from {pick.restaurant_name}" for pick in picks[:3]],
        note=(
            "Suggestions already respect the user's diet, allergies and budget. Say in one short line why "
            "they fit the time of day or weather, then offer to add one."
        ),
    )
