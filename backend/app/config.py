import os
from functools import lru_cache
from typing import Annotated, Literal
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str
    jwt_secret: str = "change-me"
    data_dir: Path = BACKEND_DIR.parent / "data"
    jwt_ttl_hours: int = 168
    simulator_enabled: bool = True
    sim_tick_seconds: int = 15
    stream_poll_seconds: float = 2.0
    stream_max_seconds: float = 240.0
    serverless: bool = Field(default_factory=lambda: bool(os.environ.get("VERCEL")))
    email_domain_check: bool = True
    email_backend: Literal["auto", "smtp", "console", "memory"] = "auto"
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 465
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from: str = ""
    code_ttl_minutes: int = 10
    weather_enabled: bool = True
    # NoDecode: let split_origins parse the comma-separated string instead of JSON
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]

    @field_validator("database_url")
    @classmethod
    def use_asyncpg_driver(cls, value: str) -> str:
        for prefix in ("postgresql://", "postgres://"):
            if value.startswith(prefix):
                return "postgresql+asyncpg://" + value[len(prefix):]
        return value

    @field_validator("data_dir")
    @classmethod
    def resolve_data_dir(cls, value: Path) -> Path:
        return value if value.is_absolute() else (BACKEND_DIR / value).resolve()

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_origins(cls, value):
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
