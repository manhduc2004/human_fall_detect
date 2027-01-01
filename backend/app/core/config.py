from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AAL Telecare Stage 3 MVP"
    APP_ENV: str = "development"
    AI_MODE: Literal["mock", "live"] = "mock"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database
    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/telecare"

    # Auth (PyJWT + Argon2)
    JWT_SECRET_KEY: str = "dev-only-insecure-secret-change-me-in-dotenv-32chars"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 720

    # Seed
    SEED_DEFAULT_PASSWORD: str = "demo123"

    # Camera & AI
    E2E_ROOT: str = str(BACKEND_ROOT / "model_artifacts" / "fall_e2e_fullft")
    CAM_P01_G01_STREAM_URL: str = "0"
    CAMERA_AUTO_START: bool = False
    CAMERA_HEARTBEAT_SECONDS: int = 5
    STAGE1_TIMEOUT_SECONDS: float = 8.0
    STAGE2_TIMEOUT_SECONDS: float = 12.0
    STAGE2_QUEUE_MAXSIZE: int = 2

    # Storage
    STORAGE_DIR: str = str(BACKEND_ROOT / "storage")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def e2e_root_path(self) -> Path:
        p = Path(self.E2E_ROOT)
        return p if p.is_absolute() else (BACKEND_ROOT / p).resolve()

    @property
    def storage_path(self) -> Path:
        p = Path(self.STORAGE_DIR)
        return p if p.is_absolute() else (BACKEND_ROOT / p).resolve()

    @property
    def snapshots_dir(self) -> Path:
        d = self.storage_path / "snapshots"
        d.mkdir(parents=True, exist_ok=True)
        return d

    @property
    def uploads_dir(self) -> Path:
        d = self.storage_path / "uploads"
        d.mkdir(parents=True, exist_ok=True)
        return d


@lru_cache
def get_settings() -> Settings:
    return Settings()
