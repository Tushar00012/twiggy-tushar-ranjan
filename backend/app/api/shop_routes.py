import asyncio
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth import current_user, current_user_header_or_query
from app.commerce.cart import add_to_cart, set_quantity, view_cart
from app.commerce.catalog import get_menu, search_restaurants
from app.commerce.orders import cancel_order, list_orders, place_order, preview_order, track_order
from app.config import get_settings
from app.constants import OrderStatus
from app.db.models import User
from app.db.session import get_session, get_session_factory
from app.suggestions import suggest
from app.usuals import usual_order
from app.schemas import (
    SuggestionResult,
    UsualOrder,
    AddItemRequest,
    CartChange,
    CartView,
    MenuResult,
    OrderHistory,
    OrderView,
    PlaceOrderRequest,
    PreviewResult,
    SearchFilters,
    SearchResult,
    SetQuantityRequest,
)

router = APIRouter()

FINAL_STATUSES = {OrderStatus.DELIVERED, OrderStatus.CANCELLED}
KEEP_ALIVE_SECONDS = 15
RECONNECT_MS = 2000


@router.get("/restaurants", response_model=SearchResult, tags=["catalog"])
async def search(
    filters: Annotated[SearchFilters, Query()],
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> SearchResult:
    return await search_restaurants(session, user, filters)


@router.get("/restaurants/{restaurant_id}/menu", response_model=MenuResult, tags=["catalog"])
async def menu(
    restaurant_id: str, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> MenuResult:
    return await get_menu(session, user, restaurant_id)


@router.get("/suggestions", response_model=SuggestionResult, tags=["catalog"])
async def suggestions(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)) -> SuggestionResult:
    return await suggest(session, user)


@router.get("/me/usual", response_model=UsualOrder, tags=["orders"])
async def usual(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)) -> UsualOrder:
    return await usual_order(session, user)


@router.get("/cart", response_model=CartView, tags=["cart"])
async def cart(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)) -> CartView:
    return await view_cart(session, user)


@router.post("/cart/items", response_model=CartChange, tags=["cart"])
async def add_item(
    request: AddItemRequest, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> CartChange:
    return await add_to_cart(session, user, request.dish_id, request.quantity)


@router.put("/cart/items/{dish_id}", response_model=CartChange, tags=["cart"])
async def set_item(
    dish_id: str,
    request: SetQuantityRequest,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> CartChange:
    return await set_quantity(session, user, dish_id, request.quantity)


@router.delete("/cart/items/{dish_id}", response_model=CartChange, tags=["cart"])
async def remove_item(
    dish_id: str, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> CartChange:
    return await set_quantity(session, user, dish_id, 0)


@router.post("/orders/preview", response_model=PreviewResult, tags=["orders"])
async def preview(user: User = Depends(current_user), session: AsyncSession = Depends(get_session)) -> PreviewResult:
    return await preview_order(session, user)


@router.post("/orders", response_model=OrderView, tags=["orders"])
async def place(
    request: PlaceOrderRequest, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> OrderView:
    return await place_order(session, user, request.confirmation_id, request.high_value_ack)


@router.get("/orders", response_model=OrderHistory, tags=["orders"])
async def history(
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> OrderHistory:
    return await list_orders(session, user, limit)


@router.get("/orders/{order_id}", response_model=OrderView, tags=["orders"])
async def track(
    order_id: str, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> OrderView:
    return await track_order(session, user, order_id)


@router.post("/orders/{order_id}/cancel", response_model=OrderView, tags=["orders"])
async def cancel(
    order_id: str, user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> OrderView:
    return await cancel_order(session, user, order_id)


def sse(event: str, data: str) -> str:
    return f"event: {event}\ndata: {data}\n\n"


@router.get("/orders/{order_id}/stream", tags=["orders"])
async def stream(
    order_id: str,
    user: User = Depends(current_user_header_or_query),
    session: AsyncSession = Depends(get_session),
    factory: async_sessionmaker = Depends(get_session_factory),
) -> StreamingResponse:
    await track_order(session, user, order_id)
    settings = get_settings()
    poll_seconds, max_seconds = settings.stream_poll_seconds, settings.stream_max_seconds

    async def events() -> AsyncIterator[str]:
        yield f"retry: {RECONNECT_MS}\n\n"
        last_status, quiet, elapsed = None, 0.0, 0.0
        while True:
            async with factory() as poll_session:
                view = await track_order(poll_session, user, order_id)
            if view.status != last_status:
                last_status, quiet = view.status, 0.0
                yield sse("status", view.model_dump_json())
            if view.status in FINAL_STATUSES:
                return
            if elapsed >= max_seconds:
                yield sse("reconnect", "{}")
                return
            if quiet >= KEEP_ALIVE_SECONDS:
                quiet = 0.0
                yield ": keep-alive\n\n"
            await asyncio.sleep(poll_seconds)
            quiet += poll_seconds
            elapsed += poll_seconds

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
