import asyncio
import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.config import get_settings
from app.db.models import Base, Dish, Restaurant

BATCH_SIZE = 500


def load_json(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


async def upsert(maker: async_sessionmaker, model, rows: list[dict]) -> None:
    columns = [column.name for column in model.__table__.columns if column.name != "id"]
    async with maker() as session:
        for start in range(0, len(rows), BATCH_SIZE):
            statement = insert(model).values(rows[start : start + BATCH_SIZE])
            statement = statement.on_conflict_do_update(
                index_elements=["id"],
                set_={name: statement.excluded[name] for name in columns},
            )
            await session.execute(statement)
        await session.commit()


async def count(maker: async_sessionmaker, model) -> int:
    async with maker() as session:
        return await session.scalar(select(func.count()).select_from(model))


async def seed_catalogue(engine: AsyncEngine, data_dir: Path) -> tuple[int, int]:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, expire_on_commit=False)
    await upsert(maker, Restaurant, load_json(data_dir / "restaurants.json"))
    await upsert(maker, Dish, load_json(data_dir / "dishes.json"))
    return await count(maker, Restaurant), await count(maker, Dish)


async def main() -> None:
    from app.db.session import engine

    restaurants, dishes = await seed_catalogue(engine, get_settings().data_dir)
    print(f"restaurants={restaurants} dishes={dishes}")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
