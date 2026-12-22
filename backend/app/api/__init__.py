from fastapi import APIRouter

from app.api.account_routes import router as account_router
from app.api.shop_routes import router as shop_router

api_router = APIRouter(prefix="/api")
api_router.include_router(account_router)
api_router.include_router(shop_router)
