from __future__ import annotations

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.workers.camera_worker import CameraRuntimeWorker
from app.workers.stage2_queue import Stage2QueueWorker


def _create_workers() -> tuple[Stage2QueueWorker, CameraRuntimeWorker]:
    settings = get_settings()
    s2 = Stage2QueueWorker(
        session_factory=SessionLocal,
        ai_mode=settings.AI_MODE,
        e2e_root=settings.e2e_root_path,
        maxsize=settings.STAGE2_QUEUE_MAXSIZE,
        timeout_seconds=settings.STAGE2_TIMEOUT_SECONDS,
    )
    cam = CameraRuntimeWorker(
        session_factory=SessionLocal,
        settings=settings,
        stage2_worker=s2,
    )
    return s2, cam


stage2_worker, camera_worker = _create_workers()
