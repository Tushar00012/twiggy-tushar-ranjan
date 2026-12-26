from collections import Counter, defaultdict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.commerce.catalog import distance_km
from app.commerce.orders import load_user_orders
from app.constants import OrderStatus
from app.db.models import Dish, Order, Restaurant, User
from app.eta import delivery_eta_minutes
from app.policy import check_dish
from app.schemas import UsualItem, UsualOrder

HISTORY_WINDOW = 20


def pick_restaurant(orders: list[Order]) -> str:
    counts = Counter(order.restaurant_id for order in orders)
    newest: dict[str, int] = {}
    for index, order in enumerate(orders):
        newest.setdefault(order.restaurant_id, index)
    return max(counts, key=lambda restaurant_id: (counts[restaurant_id], -newest[restaurant_id]))


def usual_lines(orders: list[Order]) -> list[tuple[str, int]]:
    appearances: Counter[str] = Counter()
    quantities: dict[str, Counter[int]] = defaultdict(Counter)
    for order in orders:
        for item in order.items:
            appearances[item.dish_id] += 1
            quantities[item.dish_id][item.qty] += 1
    regular = [dish_id for dish_id, seen in appearances.most_common() if seen * 2 >= len(orders)]
    if not regular:
        return [(item.dish_id, item.qty) for item in orders[0].items]
    return [(dish_id, quantities[dish_id].most_common(1)[0][0]) for dish_id in regular]


def left_out_note(items: list[UsualItem]) -> str:
    dropped = [f"{item.name} ({', '.join(item.reasons)})" for item in items if not item.allowed]
    return f" Left out because they are no longer safe for the user: {'; '.join(dropped)}." if dropped else ""


async def usual_order(session: AsyncSession, user: User) -> UsualOrder:
    history = [order for order in await load_user_orders(session, user, HISTORY_WINDOW) if order.status != OrderStatus.CANCELLED]
    if not history:
        return UsualOrder(found=False, note="The user has no past orders yet. Offer suggestions instead.")

    ids = {order.restaurant_id for order in history}
    restaurants = {r.id: r for r in await session.scalars(select(Restaurant).where(Restaurant.id.in_(ids)))}
    local = [order for order in history if restaurants[order.restaurant_id].city == user.city]
    if not local:
        return UsualOrder(
            found=False,
            note=f"The user's past orders are from restaurants outside {user.city}, so there is no usual here. Offer suggestions instead.",
        )

    restaurant = restaurants[pick_restaurant(local)]
    orders_there = [order for order in local if order.restaurant_id == restaurant.id]
    lines = usual_lines(orders_there)
    dishes = {d.id: d for d in await session.scalars(select(Dish).where(Dish.id.in_([dish_id for dish_id, _ in lines])))}

    items = []
    for dish_id, quantity in lines:
        dish = dishes[dish_id]
        verdict = check_dish(user, dish, restaurant)
        items.append(
            UsualItem(
                dish_id=dish.id,
                name=dish.name,
                quantity=quantity,
                price=dish.price,
                allowed=verdict.allowed,
                reasons=list(verdict.reasons),
            )
        )

    allowed = [item for item in items if item.allowed]
    total = sum(item.price * item.quantity for item in allowed)
    eta = None
    if allowed:
        slowest = max(dishes[item.dish_id].prep_minutes for item in allowed)
        eta = delivery_eta_minutes(slowest, distance_km(user, restaurant))

    times = len(orders_there)
    prompt = f"Your usual from {restaurant.name}?" if times > 1 else f"Same as last time from {restaurant.name}?"
    if not restaurant.is_open:
        note = f"{restaurant.name} is closed right now, so the usual can't be ordered. Offer suggestions instead."
    elif not allowed:
        note = f"None of the usual dishes from {restaurant.name} are safe for the user any more.{left_out_note(items)} Offer suggestions instead."
    else:
        note = (
            f"Ordered from {restaurant.name} {times} time{'s' if times > 1 else ''}. To reorder, add the allowed items "
            f"with add_to_cart (mode 'set', same quantities), then show the cart and ask before ordering.{left_out_note(items)}"
        )

    return UsualOrder(
        found=True,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        restaurant_open=restaurant.is_open,
        times_ordered=times,
        last_ordered_at=orders_there[0].created_at,
        items=items,
        total=total,
        eta_minutes=eta,
        over_budget=total > user.budget,
        prompt=prompt,
        note=note,
    )
