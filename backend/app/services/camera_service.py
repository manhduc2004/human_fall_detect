from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ws_manager import ws_manager
from app.db.enums import CameraStatus, PipelineEventStatus, PipelineSource
from app.db.models import Camera
from app.schemas.common import CameraPublicDTO
from app.services.audit_service import log_pipeline_event


def get_primary_camera(db: Session) -> Camera | None:
    return db.scalar(select(Camera).where(Camera.is_active.is_(True)).limit(1))


def update_camera_status(
    db: Session,
    camera: Camera,
    new_status: CameraStatus,
    *,
    event_code: str | None = None,
    message: str | None = None,
    broadcast: bool = True,
) -> Camera:
    now = datetime.now(timezone.utc)
    prev_status = camera.status
    camera.status = new_status
    if new_status == CameraStatus.ONLINE:
        camera.last_heartbeat_at = now
    camera.updated_at = now

    if event_code or prev_status != new_status:
        code = event_code or (
            "CAM_DISCONNECTED"
            if new_status == CameraStatus.OFFLINE
            else "CAM_RECONNECTED"
            if new_status == CameraStatus.ONLINE
            else "CAM_RECONNECTING"
        )
        ev_status = (
            PipelineEventStatus.ERROR
            if new_status == CameraStatus.OFFLINE
            else PipelineEventStatus.WARNING
            if new_status == CameraStatus.RECONNECTING
            else PipelineEventStatus.INFO
        )
        log_pipeline_event(
            db,
            source=PipelineSource.CAMERA,
            event_status=ev_status,
            event_code=code,
            message=message or f"Camera status changed: {prev_status.value} -> {new_status.value}",
            camera_id=camera.camera_id,
            latency_ms=0,
        )

    db.commit()
    db.refresh(camera)

    if broadcast:
        dto = CameraPublicDTO.model_validate(camera).model_dump(mode="json")
        ws_manager.broadcast_threadsafe("camera.status", dto)
    return camera


def heartbeat_camera(db: Session, camera: Camera) -> Camera:
    now = datetime.now(timezone.utc)
    camera.last_heartbeat_at = now
    camera.updated_at = now
    if camera.status != CameraStatus.ONLINE:
        camera.status = CameraStatus.ONLINE
    db.commit()
    db.refresh(camera)
    dto = CameraPublicDTO.model_validate(camera).model_dump(mode="json")
    ws_manager.broadcast_threadsafe("camera.status", dto)
    return camera
