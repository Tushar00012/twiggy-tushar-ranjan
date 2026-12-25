from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts import authenticate, create_eval_user, find_by_email, profile_view, signup, update_profile
from app.auth import current_user, issue_token
from app.commerce.errors import CommerceError
from app.config import get_settings
from app.email_check import check_email
from app.verification import confirm_code, issue_code
from app.db.models import User
from app.db.session import get_session
from app.schemas import (
    AuthResponse,
    EvalTokenRequest,
    LoginRequest,
    ProfileUpdate,
    ProfileView,
    EmailCheckResult,
    EmailRequest,
    SignupRequest,
    TokenResponse,
    VerificationPending,
    VerifyRequest,
)

router = APIRouter()


@router.post("/eval/token", response_model=TokenResponse, tags=["eval"])
async def eval_token(request: EvalTokenRequest, session: AsyncSession = Depends(get_session)) -> TokenResponse:
    user = await create_eval_user(session, request)
    return TokenResponse(token=issue_token(user.id))


@router.post("/auth/check-email", response_model=EmailCheckResult, tags=["auth"])
async def check_email_route(request: EmailRequest) -> EmailCheckResult:
    result = await check_email(request.email.strip().lower(), dns_check=get_settings().email_domain_check)
    return EmailCheckResult(ok=result.ok, reason=result.reason, message=result.message, suggestion=result.suggestion)


@router.post(
    "/auth/signup", response_model=VerificationPending, status_code=status.HTTP_202_ACCEPTED, tags=["auth"]
)
async def signup_route(request: SignupRequest, session: AsyncSession = Depends(get_session)) -> VerificationPending:
    user = await signup(session, request)
    email = user.email
    try:
        expires_in = await issue_code(session, user)
    except CommerceError as error:
        if error.code != "code_cooldown":
            raise
        await session.rollback()
        expires_in = get_settings().code_ttl_minutes * 60
    return VerificationPending(email=email, expires_in=expires_in)


@router.post("/auth/verify", response_model=AuthResponse, tags=["auth"])
async def verify_route(request: VerifyRequest, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    user = await find_by_email(session, request.email)
    if user is None:
        raise CommerceError("code_invalid", "That code isn't right. Ask for a new one")
    if user.email_verified:
        raise CommerceError("already_verified", "This email is already verified. Log in instead")
    await confirm_code(session, user, request.code)
    return AuthResponse(token=issue_token(user.id), profile=profile_view(user))


@router.post(
    "/auth/resend-code", response_model=VerificationPending, status_code=status.HTTP_202_ACCEPTED, tags=["auth"]
)
async def resend_route(request: EmailRequest, session: AsyncSession = Depends(get_session)) -> VerificationPending:
    email = request.email.strip().lower()
    user = await find_by_email(session, email)
    expires_in = get_settings().code_ttl_minutes * 60
    if user is not None and not user.email_verified:
        expires_in = await issue_code(session, user)
    return VerificationPending(email=email, expires_in=expires_in)


@router.post("/auth/login", response_model=AuthResponse, tags=["auth"])
async def login_route(request: LoginRequest, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    user = await authenticate(session, request.email, request.password)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.email_verified:
        email = user.email
        sent = True
        try:
            await issue_code(session, user)
        except CommerceError as error:
            if error.code not in ("code_cooldown", "code_limit"):
                raise
            await session.rollback()
            sent = False
        raise CommerceError(
            "email_not_verified",
            "Verify your email to log in. We've sent you a code" if sent else "Verify your email to log in. Use the code we sent you",
            {"email": email, "code_sent": sent},
        )
    return AuthResponse(token=issue_token(user.id), profile=profile_view(user))


@router.get("/me/profile", response_model=ProfileView, tags=["auth"])
async def get_profile(user: User = Depends(current_user)) -> ProfileView:
    return profile_view(user)


@router.put("/me/profile", response_model=ProfileView, tags=["auth"])
async def put_profile(
    changes: ProfileUpdate,
    user: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> ProfileView:
    return profile_view(await update_profile(session, user, changes))
