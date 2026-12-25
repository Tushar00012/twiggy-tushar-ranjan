import secrets
import uuid
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.clock import utc_now
from app.commerce.cart import build_cart_view, cart_lines, clear_cart, get_or_create_cart, lines_hash
from app.commerce.errors import CommerceError, not_found
from app.config import get_settings
from app.constants import CANCELLABLE_STATUSES, CONFIRMATION_TTL_MINUTES, HIGH_VALUE_LIMIT, OrderStatus
from app.db.models import Confirmation, Order, OrderEvent, OrderItem, Restaurant, User
from app.policy import check_dish, confirmation_problem, needs_high_value_ack
from app.schemas import OrderEventView, OrderHistory, OrderLine, OrderView, PreviewResult
from app.simulator import catch_up

CONFIRMATION_MESSAGES = {
    "not_found": "Confirmation id is not valid for this user. Call preview_order first.",
    "already_used": "This confirmation id was already used. Call preview_order again.",
    "expired": "This confirmation id has expired. Call preview_order again and re-confirm with the user.",
    "cart_changed": "The cart changed after preview. Call preview_order again and re-confirm with the user.",
}


def preview_instructions(high_value: bool) -> str:
    text = "Show this preview to the user and place the order only after they explicitly say yes."
    if high_value:
        text += (
            f" The total is above ₹{HIGH_VALUE_LIMIT:,}: ask the user to confirm the amount again"
            " and pass high_value_ack=true to place_order."
        )
    return text


async def ensure_orderable(session: AsyncSession, user: User, lines, restaurant: Restaurant | None) -> None:
    if not lines:
        raise CommerceError("empty_cart", "The cart is empty")
    if restaurant is None or not restaurant.is_open:
        raise CommerceError("restaurant_closed", "This restaurant is closed and cannot take orders")
    blocked = [
        {"dish_id": dish.id, "name": dish.name, "reasons": list(verdict.reasons)}
        for _, dish in lines
        if not (verdict := check_dish(user, dish, restaurant)).allowed
    ]
    if blocked:
        raise CommerceError("cart_blocked", "Some items are not allowed for this user", {"items": blocked})


async def preview_order(session: AsyncSession, user: User, now: datetime | None = None) -> PreviewResult:
    now = now or utc_now()
    cart = await get_or_create_cart(session, user)
    lines = await cart_lines(session, cart)
    restaurant = await session.get(Restaurant, cart.restaurant_id) if cart.restaurant_id else None
    await ensure_orderable(session, user, lines, restaurant)

    view = await build_cart_view(session, user, cart)
    high_value = needs_high_value_ack(view.subtotal)
    confirmation = Confirmation(
        id=f"cf_{secrets.token_urlsafe(12)}",
        user_id=user.id,
        cart_hash=lines_hash(cart, lines),
        total=view.subtotal,
        needs_high_value_ack=high_value,
        expires_at=now + timedelta(minutes=CONFIRMATION_TTL_MINUTES),
    )
    session.add(confirmation)
    await session.commit()
    return PreviewResult(
        confirmation_id=confirmation.id,
        expires_at=confirmation.expires_at,
        cart=view,
        total=view.subtotal,
        eta_minutes=view.eta_minutes,
        delivery_address=user.address,
        needs_high_value_ack=high_value,
        instructions=preview_instructions(high_value),
    )


async def place_order(
    session: AsyncSession,
    user: User,
    confirmation_id: str,
    high_value_ack: bool = False,
    now: datetime | None = None,
) -> OrderView:
    now = now or utc_now()
    cart = await get_or_create_cart(session, user)
    lines = await cart_lines(session, cart)
    confirmation = await session.get(Confirmation, confirmation_id) if confirmation_id else None

    problem = confirmation_problem(confirmation, user.id, lines_hash(cart, lines), now)
    if problem:
        raise CommerceError("confirmation_invalid", CONFIRMATION_MESSAGES[problem], {"reason": problem})
    if confirmation.needs_high_value_ack and not high_value_ack:
        raise CommerceError(
            "high_value_ack_required",
            f"Total ₹{confirmation.total:,} is above ₹{HIGH_VALUE_LIMIT:,}. "
            "Ask the user to confirm again, then call place_order with high_value_ack=true.",
        )

    restaurant = await session.get(Restaurant, cart.restaurant_id)
    await ensure_orderable(session, user, lines, restaurant)

    claimed = await session.scalar(
        update(Confirmation)
        .where(Confirmation.id == confirmation.id, Confirmation.used_at.is_(None))
        .values(used_at=now)
        .returning(Confirmation.id)
    )
    if claimed is None:
        raise CommerceError("confirmation_invalid", CONFIRMATION_MESSAGES["already_used"], {"reason": "already_used"})

    view = await build_cart_view(session, user, cart)
    order = Order(
        user_id=user.id,
        restaurant_id=restaurant.id,
        confirmation_id=confirmation.id,
        status=OrderStatus.PLACED,
        total=view.subtotal,
        eta_minutes=view.eta_minutes,
        address=user.address,
    )
    order.items = [
        OrderItem(dish_id=dish.id, name=dish.name, price=dish.price, qty=item.qty) for item, dish in lines
    ]
    order.events = [OrderEvent(status=OrderStatus.PLACED)]
    session.add(order)
    await clear_cart(session, cart)
    await session.commit()
    return await track_order(session, user, str(order.id))


async def load_order(session: AsyncSession, user: User, order_id: str) -> Order:
    try:
        parsed = uuid.UUID(str(order_id))
    except ValueError:
        raise not_found("Order") from None
    order = await session.scalar(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.events))
        .where(Order.id == parsed, Order.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    if order is None:
        raise not_found("Order")
    return order


async def order_view(session: AsyncSession, order: Order) -> OrderView:
    restaurant = await session.get(Restaurant, order.restaurant_id)
    return build_order_view(order, restaurant.name)


def build_order_view(order: Order, restaurant_name: str) -> OrderView:
    delivered = next((e.created_at for e in order.events if e.status == OrderStatus.DELIVERED), None)
    return OrderView(
        order_id=str(order.id),
        restaurant_id=order.restaurant_id,
        restaurant_name=restaurant_name,
        status=order.status,
        total=order.total,
        eta_minutes=order.eta_minutes,
        delivery_address=order.address,
        items=[OrderLine(dish_id=i.dish_id, name=i.name, price=i.price, quantity=i.qty) for i in order.items],
        events=[OrderEventView(status=e.status, at=e.created_at) for e in order.events],
        placed_at=order.created_at,
        delivered_at=delivered,
    )


async def load_user_orders(session: AsyncSession, user: User, limit: int) -> list[Order]:
    return list(
        await session.scalars(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.events))
            .where(Order.user_id == user.id)
            .order_by(Order.created_at.desc())
            .limit(limit)
            .execution_options(populate_existing=True)
        )
    )


async def list_orders(
    session: AsyncSession, user: User, limit: int = 20, now: datetime | None = None
) -> OrderHistory:
    orders = await load_user_orders(session, user, limit)
    moment, tick = now or utc_now(), get_settings().sim_tick_seconds
    moved = False
    for order in orders:
        moved |= bool(await catch_up(session, order.id, order.status, order.updated_at, moment, tick))
    if moved:
        await session.commit()
        orders = await load_user_orders(session, user, limit)
    ids = {order.restaurant_id for order in orders}
    names = dict((await session.execute(select(Restaurant.id, Restaurant.name).where(Restaurant.id.in_(ids)))).all())
    return OrderHistory(orders=[build_order_view(order, names[order.restaurant_id]) for order in orders])


async def load_current_order(
    session: AsyncSession, user: User, order_id: str, now: datetime | None = None
) -> Order:
    order = await load_order(session, user, order_id)
    moved = await catch_up(
        session, order.id, order.status, order.updated_at, now or utc_now(), get_settings().sim_tick_seconds
    )
    if not moved:
        return order
    await session.commit()
    return await load_order(session, user, order_id)


async def track_order(session: AsyncSession, user: User, order_id: str, now: datetime | None = None) -> OrderView:
    return await order_view(session, await load_current_order(session, user, order_id, now))


async def cancel_order(session: AsyncSession, user: User, order_id: str, now: datetime | None = None) -> OrderView:
    order = await load_current_order(session, user, order_id, now)
    if order.status not in CANCELLABLE_STATUSES:
        raise CommerceError(
            "not_cancellable",
            f"Order is {order.status} and can no longer be cancelled",
            {"status": order.status},
        )
    order.status = OrderStatus.CANCELLED
    session.add(OrderEvent(order_id=order.id, status=OrderStatus.CANCELLED))
    await session.commit()
    return await track_order(session, user, order_id)
