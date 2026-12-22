from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts import authenticate, create_eval_user, profile_view, signup, update_profile
from app.auth import current_user, issue_token
from app.db.models import User
from app.db.session import get_session
from app.schemas import (
    AuthResponse,
    EvalTokenRequest,
    LoginRequest,
    ProfileUpdate,
    ProfileView,
    SignupRequest,
    TokenResponse,
)

router = APIRouter()


@router.post("/eval/token", response_model=TokenResponse, tags=["eval"])
async def eval_token(request: EvalTokenRequest, session: AsyncSession = Depends(get_session)) -> TokenResponse:
    user = await create_eval_user(session, request)
    return TokenResponse(token=issue_token(user.id))


@router.post("/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED, tags=["auth"])
async def signup_route(request: SignupRequest, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    user = await signup(session, request)
    return AuthResponse(token=issue_token(user.id), profile=profile_view(user))


@router.post("/auth/login", response_model=AuthResponse, tags=["auth"])
async def login_route(request: LoginRequest, session: AsyncSession = Depends(get_session)) -> AuthResponse:
    user = await authenticate(session, request.email, request.password)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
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
