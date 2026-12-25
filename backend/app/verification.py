import hashlib
import hmac
import secrets
from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import utc_now
from app.commerce.errors import CommerceError
from app.config import get_settings
from app.db.models import EmailCode, User
from app.mailer import send_code_email

MAX_ATTEMPTS = 5
RESEND_COOLDOWN = timedelta(seconds=30)
SEND_WINDOW = timedelta(hours=1)
MAX_SENDS_PER_WINDOW = 5


def _hash(user: User, code: str) -> str:
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"{user.id}:{code}".encode(), hashlib.sha256).hexdigest()


def _as_aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=utc_now().tzinfo)


async def issue_code(session: AsyncSession, user: User, now: datetime | None = None) -> int:
    moment = now or utc_now()
    record = await session.get(EmailCode, user.id)
    if record is not None:
        waited = moment - _as_aware(record.sent_at)
        if waited < RESEND_COOLDOWN:
            seconds = int((RESEND_COOLDOWN - waited).total_seconds()) + 1
            raise CommerceError("code_cooldown", f"Wait {seconds} seconds before asking for another code", {"retry_after": seconds})
        if moment - _as_aware(record.window_started_at) >= SEND_WINDOW:
            record.window_started_at, record.sends_in_window = moment, 0
        if record.sends_in_window >= MAX_SENDS_PER_WINDOW:
            raise CommerceError("code_limit", "Too many codes requested. Try again in an hour")
    code = f"{secrets.randbelow(1_000_000):06d}"
    if record is None:
        record = EmailCode(user_id=user.id, window_started_at=moment, sends_in_window=0)
        session.add(record)
    record.code_hash = _hash(user, code)
    record.expires_at = moment + timedelta(minutes=get_settings().code_ttl_minutes)
    record.attempts = 0
    record.sent_at = moment
    record.sends_in_window += 1
    await session.flush()
    await send_code_email(user.email, code)
    await session.commit()
    return get_settings().code_ttl_minutes * 60


async def confirm_code(session: AsyncSession, user: User, code: str, now: datetime | None = None) -> None:
    moment = now or utc_now()
    record = await session.get(EmailCode, user.id)
    if record is None:
        raise CommerceError("code_invalid", "That code isn't right. Ask for a new one")
    if moment >= _as_aware(record.expires_at):
        raise CommerceError("code_expired", "That code has expired. Ask for a new one")
    if record.attempts >= MAX_ATTEMPTS:
        raise CommerceError("code_locked", "Too many wrong tries. Ask for a new code")
    if not hmac.compare_digest(record.code_hash, _hash(user, code.strip())):
        record.attempts += 1
        await session.commit()
        left = MAX_ATTEMPTS - record.attempts
        if left == 0:
            raise CommerceError("code_locked", "Too many wrong tries. Ask for a new code")
        raise CommerceError("code_invalid", f"That code isn't right. {left} {'try' if left == 1 else 'tries'} left", {"attempts_left": left})
    user.email_verified = True
    await session.delete(record)
    await session.commit()
