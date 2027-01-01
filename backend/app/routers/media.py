from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user
from app.db.models import Incident, User
from app.db.session import get_db
from app.schemas.views import HealthResponseDTO
from app.services import camera_service
from app.workers.runtime import camera_worker, stage2_worker

router = APIRouter(tags=["media-health"])


@router.get("/health", response_model=HealthResponseDTO)
def health_check(db: Session = Depends(get_db)) -> HealthResponseDTO:
    settings = get_settings()
    db_ok = True
    cam_status = "UNKNOWN"
    try:
        db.execute(text("SELECT 1"))
        cam = camera_service.get_primary_camera(db)
        cam_status = cam.status.value if cam else "NOT_CONFIGURED"
    except Exception:
        db_ok = False
        cam_status = "DB_UNAVAILABLE"

    return HealthResponseDTO(
        status="ok" if db_ok else "degraded",
        database_ok=db_ok,
        ai_mode=settings.AI_MODE,
        vlm_ready=stage2_worker.vlm_ready,
        camera_status=cam_status,
        camera_capture_enabled=camera_worker.is_capture_enabled,
        worker_running=camera_worker.running,
        queue_depth=stage2_worker.queue_depth,
    )


@router.get("/api/camera/status")
def get_camera_capture_status(
    _current_user: User = Depends(get_current_user),
) -> dict[str, object]:
    return {
        "capture_enabled": camera_worker.is_capture_enabled,
        "ai_mode": get_settings().AI_MODE,
        "source_type": camera_worker.current_source_type,
        "video_name": camera_worker.current_video_name,
        "video_paused": camera_worker.video_paused,
        "video_stop_reason": camera_worker.video_stop_reason,
    }


@router.get("/api/incidents/{incident_id}/snapshot")
def get_incident_snapshot(
    incident_id: str,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    inc = db.get(Incident, incident_id)
    if inc is None or not inc.snapshot_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy ảnh snapshot.")

    snapshots_dir = get_settings().snapshots_dir.resolve()
    # Prevent path traversal — only allow files strictly inside snapshots_dir
    candidate = (snapshots_dir / Path(inc.snapshot_path).name).resolve()
    if snapshots_dir not in candidate.parents or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tệp snapshot không tồn tại.")

    media_type = "image/png" if candidate.suffix.lower() == ".png" else "image/jpeg"
    return FileResponse(candidate, media_type=media_type)


@router.get("/api/camera/stream")
def camera_mjpeg_stream(
    _current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    """Sync MJPEG generator so camera streaming never blocks the asyncio event loop."""
    return StreamingResponse(
        camera_worker.iter_mjpeg_frames(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )
