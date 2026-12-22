import uuid
from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.config import get_settings


def unique_statement_name() -> str:
    return f"__asyncpg_{uuid.uuid4().hex}__"


def build_engine():
    settings = get_settings()
    pool_args = {"poolclass": NullPool} if settings.serverless else {"pool_pre_ping": True}
    return create_async_engine(
        settings.database_url,
        connect_args={"statement_cache_size": 0, "prepared_statement_name_func": unique_statement_name},
        **pool_args,
    )


engine = build_engine()

SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session


def get_session_factory() -> async_sessionmaker:
    return SessionLocal
