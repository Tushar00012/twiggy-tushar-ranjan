import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.models import Base

log = logging.getLogger(__name__)

COLUMN_EXISTS = text(
    "SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'email_verified'"
)
ADD_EMAIL_VERIFIED = text("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT true")

_done = False


async def ensure_schema(engine: AsyncEngine) -> None:
    global _done
    if _done:
        return
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if (await conn.execute(COLUMN_EXISTS)).first() is None:
            await conn.execute(ADD_EMAIL_VERIFIED)
            log.info("Added users.email_verified (existing accounts marked verified)")
    _done = True
