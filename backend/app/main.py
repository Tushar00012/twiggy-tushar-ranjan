import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api import api_router
from app.commerce.errors import CommerceError
from app.config import get_settings
from app.db.migrate import ensure_schema
from app.db.session import SessionLocal, engine, get_session
from app.mcp_server import build_mcp_app, mcp
from app.simulator import run_simulator

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    try:
        await ensure_schema(engine)
    except Exception:
        logging.getLogger(__name__).exception("Schema check failed; continuing")
    stop = asyncio.Event()
    task = None
    if settings.simulator_enabled and not settings.serverless:
        task = asyncio.create_task(run_simulator(SessionLocal, settings.sim_tick_seconds, stop))
    async with mcp.session_manager.run():
        yield
    stop.set()
    if task is not None:
        await task


mcp_app = build_mcp_app()

app = FastAPI(title="Twiggy Commerce API", version="0.3.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(CommerceError)
async def commerce_error_handler(request: Request, error: CommerceError) -> JSONResponse:
    return JSONResponse(status_code=error.http_status, content=error.to_dict())


app.include_router(api_router)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}


@app.get("/health/db")
async def health_db(session: AsyncSession = Depends(get_session)) -> dict:
    restaurants = await session.scalar(text("SELECT count(*) FROM restaurants"))
    dishes = await session.scalar(text("SELECT count(*) FROM dishes"))
    return {"status": "ok", "restaurants": restaurants, "dishes": dishes}


app.mount("/", mcp_app)
