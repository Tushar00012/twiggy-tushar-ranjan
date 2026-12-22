import asyncio
import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.commerce.orders import utc_now
from app.constants import ORDER_FLOW, OrderStatus
from app.db.models import Order, OrderEvent

logger = logging.getLogger("twiggy.simulator")

ACTIVE_STATUSES = ORDER_FLOW[:-1]


def next_status(status: str) -> OrderStatus | None:
    if status not in ACTIVE_STATUSES:
        return None
    return ORDER_FLOW[ORDER_FLOW.index(OrderStatus(status)) + 1]


async def advance_due_orders(
    session: AsyncSession, now: datetime, min_age_seconds: int
) -> list[tuple[uuid.UUID, OrderStatus]]:
    cutoff = now - timedelta(seconds=min_age_seconds)
    due = (
        await session.execute(
            select(Order.id, Order.status).where(Order.status.in_(ACTIVE_STATUSES), Order.updated_at <= cutoff)
        )
    ).all()
    moved = []
    for order_id, status in due:
        target = next_status(status)
        claimed = await session.scalar(
            update(Order)
            .where(Order.id == order_id, Order.status == status)
            .values(status=target, updated_at=now)
            .returning(Order.id)
        )
        if claimed is not None:
            session.add(OrderEvent(order_id=order_id, status=target))
            moved.append((order_id, target))
    await session.commit()
    return moved


async def run_simulator(factory: async_sessionmaker, tick_seconds: int, stop: asyncio.Event) -> None:
    logger.info("Order simulator started, tick=%ss", tick_seconds)
    while not stop.is_set():
        try:
            async with factory() as session:
                moved = await advance_due_orders(session, utc_now(), tick_seconds)
            for order_id, status in moved:
                logger.info("Order %s -> %s", order_id, status)
        except Exception:
            logger.exception("Simulator tick failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=tick_seconds)
        except TimeoutError:
            pass
