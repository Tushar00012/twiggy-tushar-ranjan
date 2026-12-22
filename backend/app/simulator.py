import asyncio
import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clock import utc_now
from app.constants import ORDER_FLOW, OrderStatus
from app.db.models import Order, OrderEvent

logger = logging.getLogger("twiggy.simulator")

ACTIVE_STATUSES = ORDER_FLOW[:-1]


def next_status(status: str) -> OrderStatus | None:
    if status not in ACTIVE_STATUSES:
        return None
    return ORDER_FLOW[ORDER_FLOW.index(OrderStatus(status)) + 1]


async def catch_up(
    session: AsyncSession,
    order_id: uuid.UUID,
    status: str,
    updated_at: datetime,
    now: datetime,
    tick_seconds: int,
) -> list[OrderStatus]:
    step = timedelta(seconds=tick_seconds)
    moved = []
    while status in ACTIVE_STATUSES and updated_at + step <= now:
        target, stamp = next_status(status), updated_at + step
        claimed = await session.scalar(
            update(Order)
            .where(Order.id == order_id, Order.status == status)
            .values(status=target, updated_at=stamp)
            .returning(Order.id)
        )
        if claimed is None:
            break
        session.add(OrderEvent(order_id=order_id, status=target, created_at=stamp))
        status, updated_at = target, stamp
        moved.append(target)
    return moved


async def advance_due_orders(
    session: AsyncSession, now: datetime, tick_seconds: int
) -> list[tuple[uuid.UUID, OrderStatus]]:
    cutoff = now - timedelta(seconds=tick_seconds)
    due = (
        await session.execute(
            select(Order.id, Order.status, Order.updated_at).where(
                Order.status.in_(ACTIVE_STATUSES), Order.updated_at <= cutoff
            )
        )
    ).all()
    moved = []
    for order_id, status, updated_at in due:
        moved.extend((order_id, target) for target in await catch_up(session, order_id, status, updated_at, now, tick_seconds))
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
