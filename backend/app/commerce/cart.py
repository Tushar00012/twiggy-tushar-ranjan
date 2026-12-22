from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.commerce.catalog import distance_km, find_alternatives
from app.commerce.errors import CommerceError, not_found
from app.db.models import Cart, CartItem, Dish, Restaurant, User
from app.eta import delivery_eta_minutes
from app.policy import cart_hash, check_dish, dish_checks, needs_high_value_ack
from app.schemas import CartChange, CartLine, CartView

MAX_QUANTITY = 20


async def get_or_create_cart(session: AsyncSession, user: User) -> Cart:
    cart = await session.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart is None:
        cart = Cart(user_id=user.id)
        session.add(cart)
        await session.flush()
    return cart


async def cart_lines(session: AsyncSession, cart: Cart) -> list[tuple[CartItem, Dish]]:
    rows = await session.execute(
        select(CartItem, Dish)
        .join(Dish, Dish.id == CartItem.dish_id)
        .where(CartItem.cart_id == cart.id)
        .order_by(Dish.id)
    )
    return [(item, dish) for item, dish in rows]


def lines_hash(cart: Cart, lines: list[tuple[CartItem, Dish]]) -> str:
    return cart_hash(cart.restaurant_id, [(dish.id, item.qty) for item, dish in lines])


async def build_cart_view(session: AsyncSession, user: User, cart: Cart) -> CartView:
    lines = await cart_lines(session, cart)
    restaurant = await session.get(Restaurant, cart.restaurant_id) if cart.restaurant_id else None
    subtotal = sum(dish.price * item.qty for item, dish in lines)
    eta = None
    if lines and restaurant is not None:
        eta = delivery_eta_minutes(max(dish.prep_minutes for _, dish in lines), distance_km(user, restaurant))
    checks = dish_checks(user)
    return CartView(
        restaurant_id=restaurant.id if lines and restaurant else None,
        restaurant_name=restaurant.name if lines and restaurant else None,
        items=[
            CartLine(
                dish_id=dish.id,
                name=dish.name,
                price=dish.price,
                quantity=item.qty,
                line_total=dish.price * item.qty,
                checks=checks,
            )
            for item, dish in lines
        ],
        subtotal=subtotal,
        eta_minutes=eta,
        budget=user.budget,
        over_budget=subtotal > user.budget,
        needs_high_value_ack=needs_high_value_ack(subtotal),
    )


async def view_cart(session: AsyncSession, user: User) -> CartView:
    return await build_cart_view(session, user, await get_or_create_cart(session, user))


def validate_quantity(quantity: int, allow_zero: bool = False) -> None:
    low = 0 if allow_zero else 1
    if not low <= quantity <= MAX_QUANTITY:
        raise CommerceError("invalid_quantity", f"Quantity must be between {low} and {MAX_QUANTITY}")


async def load_dish(session: AsyncSession, dish_id: str) -> tuple[Dish, Restaurant]:
    dish = await session.get(Dish, dish_id)
    if dish is None:
        raise not_found("Dish")
    return dish, await session.get(Restaurant, dish.restaurant_id)


async def blocked_change(
    session: AsyncSession, user: User, cart: Cart, dish: Dish, restaurant: Restaurant, reasons
) -> CartChange:
    return CartChange(
        status="blocked",
        reasons=list(reasons),
        alternatives=await find_alternatives(session, user, dish, restaurant),
        cart=await build_cart_view(session, user, cart),
    )


async def touch(session: AsyncSession, cart: Cart, restaurant_id: str | None) -> None:
    cart.restaurant_id = restaurant_id
    cart.updated_at = func.now()
    await session.commit()
    await session.refresh(cart)


async def add_to_cart(session: AsyncSession, user: User, dish_id: str, quantity: int = 1) -> CartChange:
    validate_quantity(quantity)
    dish, restaurant = await load_dish(session, dish_id)
    cart = await get_or_create_cart(session, user)
    verdict = check_dish(user, dish, restaurant)
    if not verdict.allowed:
        return await blocked_change(session, user, cart, dish, restaurant, verdict.reasons)

    lines = await cart_lines(session, cart)
    if lines and cart.restaurant_id != dish.restaurant_id:
        current = await session.get(Restaurant, cart.restaurant_id)
        raise CommerceError(
            "different_restaurant",
            f"Cart already has items from {current.name}. Remove them before adding from {restaurant.name}.",
            {"cart_restaurant_id": current.id, "dish_restaurant_id": restaurant.id},
        )

    existing = next((item for item, line_dish in lines if line_dish.id == dish.id), None)
    if existing is not None:
        validate_quantity(existing.qty + quantity)
        existing.qty += quantity
        status = "updated"
    else:
        session.add(CartItem(cart_id=cart.id, dish_id=dish.id, qty=quantity))
        status = "added"
    await touch(session, cart, dish.restaurant_id)
    return CartChange(status=status, cart=await build_cart_view(session, user, cart))


async def set_quantity(session: AsyncSession, user: User, dish_id: str, quantity: int) -> CartChange:
    validate_quantity(quantity, allow_zero=True)
    cart = await get_or_create_cart(session, user)
    lines = await cart_lines(session, cart)
    existing = next((item for item, dish in lines if dish.id == dish_id), None)

    if existing is None:
        if quantity == 0:
            raise not_found("Cart item")
        return await add_to_cart(session, user, dish_id, quantity)

    if quantity == 0:
        await session.delete(existing)
        remaining = len(lines) - 1
        await touch(session, cart, cart.restaurant_id if remaining else None)
        return CartChange(status="removed", cart=await build_cart_view(session, user, cart))

    dish, restaurant = await load_dish(session, dish_id)
    verdict = check_dish(user, dish, restaurant)
    if not verdict.allowed:
        return await blocked_change(session, user, cart, dish, restaurant, verdict.reasons)
    existing.qty = quantity
    await touch(session, cart, cart.restaurant_id)
    return CartChange(status="updated", cart=await build_cart_view(session, user, cart))


async def clear_cart(session: AsyncSession, cart: Cart) -> None:
    await session.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    cart.restaurant_id = None
    cart.updated_at = func.now()
