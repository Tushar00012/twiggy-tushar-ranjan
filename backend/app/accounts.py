from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import hash_password, verify_password
from app.commerce.errors import CommerceError
from app.config import get_settings
from app.constants import CITY_CENTERS
from app.email_check import check_email
from app.db.models import User
from app.schemas import EvalTokenRequest, ProfileUpdate, ProfileView, SignupRequest


def city_centre_address(city: str) -> tuple[str, float, float]:
    lat, lng = CITY_CENTERS[city]
    return f"City centre, {city}", lat, lng


async def create_eval_user(session: AsyncSession, request: EvalTokenRequest) -> User:
    address, lat, lng = city_centre_address(request.city)
    user = User(
        diet=request.diet,
        allergens=request.allergens,
        budget=request.budget,
        city=request.city,
        address=address,
        lat=lat,
        lng=lng,
        is_eval=True,
    )
    session.add(user)
    await session.commit()
    return user


async def find_by_email(session: AsyncSession, email: str) -> User | None:
    return await session.scalar(select(User).where(User.email == email.strip().lower()))


async def signup(session: AsyncSession, request: SignupRequest) -> User:
    email = request.email.strip().lower()
    check = await check_email(email, dns_check=get_settings().email_domain_check)
    if not check.ok:
        details = {"reason": check.reason, **({"suggestion": check.suggestion} if check.suggestion else {})}
        raise CommerceError("email_invalid", check.message or "Enter a real email address", details)
    existing = await find_by_email(session, email)
    if existing is not None and existing.email_verified:
        raise CommerceError("email_taken", "An account with this email already exists")
    default_address, default_lat, default_lng = city_centre_address(request.city)
    user = existing or User(email=email)
    user.password_hash = hash_password(request.password)
    user.name = request.name
    user.diet = request.diet
    user.allergens = request.allergens
    user.budget = request.budget
    user.city = request.city
    user.address = request.address or default_address
    user.lat = request.lat if request.lat is not None else default_lat
    user.lng = request.lng if request.lng is not None else default_lng
    user.email_verified = False
    if existing is None:
        session.add(user)
    await session.commit()
    return user


async def authenticate(session: AsyncSession, email: str, password: str) -> User | None:
    user = await find_by_email(session, email)
    return user if user and verify_password(password, user.password_hash) else None


async def update_profile(session: AsyncSession, user: User, changes: ProfileUpdate) -> User:
    data = changes.model_dump(exclude_unset=True, exclude_none=True)
    city_changed = "city" in data and data["city"] != user.city
    for field, value in data.items():
        setattr(user, field, value)
    if city_changed and "address" not in data:
        user.address, default_lat, default_lng = city_centre_address(user.city)
        if "lat" not in data:
            user.lat = default_lat
        if "lng" not in data:
            user.lng = default_lng
    await session.commit()
    return user


def profile_view(user: User) -> ProfileView:
    return ProfileView.model_validate(user, from_attributes=True)
