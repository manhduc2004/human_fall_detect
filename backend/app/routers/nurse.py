from __future__ import annotations

from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import case, select
from sqlalchemy.orm import Session

from app.core.config import get_settings

from app.core.security import require_role
from app.core.ws_manager import ws_manager
from app.db.enums import IncidentPriority, OrderStatus, UserRole, WorkflowStatus
from app.db.models import (
    Bed,
    Camera,
    CareAssignment,
    DoctorOrder,
    Incident,
    Patient,
    Room,
    User,
)
from app.db.session import get_db
from app.schemas.auth import UserPublicDTO
from app.schemas.common import BedDTO, CameraPublicDTO, PatientBasicDTO, PatientDetailDTO, RoomDTO
from app.schemas.incident import (
    AcknowledgeRequest,
    IncidentPublicDTO,
    IncidentWithAuditDTO,
    MuteRequest,
    VerifyIncidentRequest,
    EscalateRequest,
)
from app.schemas.order import DoctorOrderDTO, ExecuteOrderRequest
from app.schemas.views import NurseMonitorDTO, NurseOverviewDTO, PatientProfileResponseDTO
from app.services import audit_service, incident_service, order_service
from app.workers.runtime import camera_worker

router = APIRouter(
    prefix="/api/nurse",
    tags=["nurse"],
    dependencies=[Depends(require_role(UserRole.NURSE))],
)


def _get_mvp_entities(db: Session) -> tuple[Room, Bed, Camera, Patient]:
    room = db.scalar(select(Room).limit(1))
    bed = db.scalar(select(Bed).limit(1))
    camera = db.scalar(select(Camera).limit(1))
    patient = db.scalar(select(Patient).limit(1))
    if not room or not bed or not camera or not patient:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Dữ liệu phòng/giường/camera/bệnh nhân chưa được khởi tạo (chạy seed).",
        )
    return room, bed, camera, patient


def _find_patient(db: Session, patient_ref: str) -> Patient:
    try:
        UUID(patient_ref)
        is_uuid = True
    except ValueError:
        is_uuid = False

    if is_uuid:
        patient = db.scalar(select(Patient).where(Patient.patient_id == patient_ref))
    else:
        patient = db.scalar(select(Patient).where(Patient.patient_code == patient_ref))
    if patient is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy bệnh nhân.")
    return patient


@router.get("/overview", response_model=NurseOverviewDTO)
def nurse_overview(db: Session = Depends(get_db)) -> NurseOverviewDTO:
    room, bed, camera, patient = _get_mvp_entities(db)
    incidents = list(db.scalars(select(Incident)).all())
    pending_count = sum(1 for i in incidents if i.workflow_status == WorkflowStatus.PENDING)
    orders = list(db.scalars(select(DoctorOrder)).all())
    issued_orders = sum(
        1 for o in orders if o.status in (OrderStatus.ISSUED, OrderStatus.IN_PROGRESS)
    )
    return NurseOverviewDTO(
        room=RoomDTO.model_validate(room),
        bed=BedDTO.model_validate(bed),
        camera=CameraPublicDTO.model_validate(camera),
        patient=PatientBasicDTO.model_validate(patient),
        pending_incidents_count=pending_count,
        issued_orders_count=issued_orders,
        total_incidents_count=len(incidents),
    )


@router.get("/monitor", response_model=NurseMonitorDTO)
def nurse_monitor(db: Session = Depends(get_db)) -> NurseMonitorDTO:
    room, bed, camera, patient = _get_mvp_entities(db)
    primary_doctor = db.get(User, patient.primary_doctor_id) if patient.primary_doctor_id else None
    care = db.scalar(
        select(CareAssignment).where(
            CareAssignment.patient_id == patient.patient_id,
            CareAssignment.is_active.is_(True),
        )
    )
    assigned_nurse = db.get(User, care.nurse_id) if care else None

    active_inc = db.scalar(
        select(Incident)
        .where(Incident.workflow_status.notin_([WorkflowStatus.RESOLVED, WorkflowStatus.FALSE_ALARM]))
        .order_by(Incident.detected_at.desc())
        .limit(1)
    )
    timeline_target = active_inc or db.scalar(
        select(Incident).order_by(Incident.detected_at.desc()).limit(1)
    )
    timeline_logs = (
        audit_service.serialize_audit_logs(
            db, incident_service.get_incident_audit_logs(db, timeline_target.incident_id)[-12:]
        )
        if timeline_target
        else []
    )

    return NurseMonitorDTO(
        room=RoomDTO.model_validate(room),
        bed=BedDTO.model_validate(bed),
        camera=CameraPublicDTO.model_validate(camera),
        patient=PatientBasicDTO.model_validate(patient),  # Strictly NO medical_summary
        primary_doctor=UserPublicDTO.model_validate(primary_doctor) if primary_doctor else None,
        assigned_nurse=UserPublicDTO.model_validate(assigned_nurse) if assigned_nurse else None,
        live_stage1_status=camera_worker.live_stage1_status,
        active_incident=incident_service.serialize_incident(active_inc) if active_inc else None,
        timeline_logs=timeline_logs,
    )


@router.get("/alerts", response_model=list[IncidentPublicDTO])
def nurse_alerts(
    workflow_status: WorkflowStatus | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[IncidentPublicDTO]:
    priority_rank = case(
        (Incident.priority_level == IncidentPriority.HIGH, 0),
        (Incident.priority_level == IncidentPriority.MEDIUM, 1),
        else_=2,
    )
    stmt = select(Incident).order_by(priority_rank.asc(), Incident.detected_at.desc())
    if workflow_status is not None:
        stmt = stmt.where(Incident.workflow_status == workflow_status)
    rows = list(db.scalars(stmt).all())
    return [incident_service.serialize_incident(i) for i in rows]


@router.get("/patients/{patient_id}", response_model=PatientProfileResponseDTO)
def nurse_patient_detail(patient_id: str, db: Session = Depends(get_db)) -> PatientProfileResponseDTO:
    room, bed, camera, _ = _get_mvp_entities(db)
    patient = _find_patient(db, patient_id)
    primary_doctor = db.get(User, patient.primary_doctor_id) if patient.primary_doctor_id else None
    care = db.scalar(
        select(CareAssignment).where(
            CareAssignment.patient_id == patient.patient_id,
            CareAssignment.is_active.is_(True),
        )
    )
    assigned_nurse = db.get(User, care.nurse_id) if care else None
    incidents = list(
        db.scalars(
            select(Incident)
            .where(Incident.patient_id == patient.patient_id)
            .order_by(Incident.detected_at.desc())
        ).all()
    )
    orders = order_service.list_orders(db)
    return PatientProfileResponseDTO(
        room=RoomDTO.model_validate(room),
        bed=BedDTO.model_validate(bed),
        camera=CameraPublicDTO.model_validate(camera),
        patient=PatientDetailDTO.model_validate(patient),
        primary_doctor=UserPublicDTO.model_validate(primary_doctor) if primary_doctor else None,
        assigned_nurse=UserPublicDTO.model_validate(assigned_nurse) if assigned_nurse else None,
        incidents=[incident_service.serialize_incident(i) for i in incidents],
        orders=[order_service.serialize_order(db, o) for o in orders],
    )


@router.get("/incidents/{incident_id}", response_model=IncidentWithAuditDTO)
def nurse_incident_detail(incident_id: str, db: Session = Depends(get_db)) -> IncidentWithAuditDTO:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")
    logs = audit_service.serialize_audit_logs(db, incident_service.get_incident_audit_logs(db, incident_id))
    base = incident_service.serialize_incident(inc)
    return IncidentWithAuditDTO(**base.model_dump(), audit_logs=logs)


@router.get("/history", response_model=list[IncidentPublicDTO])
def nurse_history(
    include_all: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[IncidentPublicDTO]:
    stmt = select(Incident).order_by(Incident.detected_at.desc())
    if not include_all:
        stmt = stmt.where(
            Incident.workflow_status.in_([WorkflowStatus.RESOLVED, WorkflowStatus.FALSE_ALARM])
        )
    rows = list(db.scalars(stmt).all())
    return [incident_service.serialize_incident(i) for i in rows]


@router.post("/incidents/{incident_id}/mute", response_model=IncidentPublicDTO)
async def nurse_mute_incident(
    incident_id: str,
    body: MuteRequest | None = None,
    current_user: User = Depends(require_role(UserRole.NURSE)),
    db: Session = Depends(get_db),
) -> IncidentPublicDTO:
    inc = incident_service.mute_or_unmute_incident(
        db,
        incident_id=incident_id,
        actor=current_user,
        mute=True,
        note=body.note if body else None,
    )
    dto = incident_service.serialize_incident(inc)
    await ws_manager.broadcast("incident.updated", dto.model_dump(mode="json"))
    return dto


@router.post("/incidents/{incident_id}/unmute", response_model=IncidentPublicDTO)
async def nurse_unmute_incident(
    incident_id: str,
    body: MuteRequest | None = None,
    current_user: User = Depends(require_role(UserRole.NURSE)),
    db: Session = Depends(get_db),
) -> IncidentPublicDTO:
    inc = incident_service.mute_or_unmute_incident(
        db,
        incident_id=incident_id,
        actor=current_user,
        mute=False,
        note=body.note if body else None,
    )
    dto = incident_service.serialize_incident(inc)
    await ws_manager.broadcast("incident.updated", dto.model_dump(mode="json"))
    return dto


@router.post("/incidents/{incident_id}/acknowledge", response_model=IncidentPublicDTO)
async def nurse_acknowledge(
    incident_id: str,
    body: AcknowledgeRequest | None = None,
    current_user: User = Depends(require_role(UserRole.NURSE)),
    db: Session = Depends(get_db),
) -> IncidentPublicDTO:
    inc = incident_service.acknowledge_incident(
        db,
        incident_id=incident_id,
        nurse=current_user,
        nurse_note=body.nurse_note if body else None,
    )
    dto = incident_service.serialize_incident(inc)
    await ws_manager.broadcast("incident.updated", dto.model_dump(mode="json"))
    return dto


@router.post("/incidents/{incident_id}/verify", response_model=IncidentPublicDTO)
async def nurse_verify(
    incident_id: str,
    body: VerifyIncidentRequest,
    current_user: User = Depends(require_role(UserRole.NURSE)),
    db: Session = Depends(get_db),
) -> IncidentPublicDTO:
    inc = incident_service.verify_incident(
        db,
        incident_id=incident_id,
        nurse=current_user,
        decision=body.decision,
        false_alarm_reason=body.false_alarm_reason,
        nurse_note=body.nurse_note,
    )
    dto = incident_service.serialize_incident(inc)
    await ws_manager.broadcast("incident.updated", dto.model_dump(mode="json"))
    return dto


@router.post("/incidents/{incident_id}/escalate", response_model=IncidentPublicDTO)
async def nurse_escalate(
    incident_id: str,
    body: EscalateRequest | None = None,
    current_user: User = Depends(require_role(UserRole.NURSE)),
    db: Session = Depends(get_db),
) -> IncidentPublicDTO:
    inc = incident_service.escalate_incident(
        db,
        incident_id=incident_id,
        nurse=current_user,
        nurse_note=body.nurse_note if body else None,
        doctor_id=body.doctor_id if body else None,
    )
    dto = incident_service.serialize_incident(inc)
    await ws_manager.broadcast("incident.updated", dto.model_dump(mode="json"))
    return dto


@router.get("/orders", response_model=list[DoctorOrderDTO])
def nurse_list_orders(db: Session = Depends(get_db)) -> list[DoctorOrderDTO]:
    orders = order_service.list_orders(db)
    return [order_service.serialize_order(db, o) for o in orders]


@router.patch("/orders/{order_id}/execute", response_model=DoctorOrderDTO)
async def nurse_execute_order(
    order_id: str,
    body: ExecuteOrderRequest,
    current_user: User = Depends(require_role(UserRole.NURSE)),
    db: Session = Depends(get_db),
) -> DoctorOrderDTO:
    order, inc = order_service.execute_order(
        db,
        order_id=order_id,
        nurse=current_user,
        target_status=body.status,
        execution_note=body.execution_note,
        close_incident=body.close_incident,
    )
    order_dto = order_service.serialize_order(db, order)
    await ws_manager.broadcast("order.updated", order_dto.model_dump(mode="json"))
    if inc is not None:
        inc_dto = incident_service.serialize_incident(inc)
        await ws_manager.broadcast("incident.updated", inc_dto.model_dump(mode="json"))
    return order_dto


@router.post("/camera/start")
def nurse_start_camera() -> dict[str, object]:
    """Start live camera capture ONLY after explicit user consent."""
    camera_worker.enable_capture(source_override=None, source_label=None)
    return {"capture_enabled": True, "source_type": "camera", "video_name": None}


ALLOWED_VIDEO_EXTS = {".mp4", ".avi", ".mov", ".mkv", ".webm"}
MAX_UPLOAD_VIDEO_BYTES = 200 * 1024 * 1024  # 200 MB


@router.post("/camera/upload-video")
async def nurse_upload_test_video(file: UploadFile = File(...)) -> dict[str, object]:
    """Accept a user-selected video file, run it through Stage 1 (RF_PLUS_GATE) + Stage 2 AI,
    and automatically delete the temporary file when stopped or replaced."""
    original_name = Path(file.filename or "video.mp4").name
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Định dạng không hỗ trợ ({ext}). Chỉ nhận: .mp4, .avi, .mov, .mkv, .webm.",
        )

    uploads_dir = get_settings().uploads_dir.resolve()
    temp_path = uploads_dir / f"upload_{uuid4().hex[:10]}{ext}"
    total = 0
    try:
        with temp_path.open("wb") as out:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_UPLOAD_VIDEO_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail="File video vượt quá giới hạn 200 MB.",
                    )
                out.write(chunk)
    except Exception:
        temp_path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()

    camera_worker.enable_capture(
        source_override=str(temp_path),
        source_label=original_name,
        temp_video_path=temp_path,
    )
    return {"capture_enabled": True, "source_type": "video", "video_name": original_name}


@router.post("/camera/replay-video")
def nurse_replay_test_video() -> dict[str, object]:
    """Replay the currently loaded uploaded video from the beginning."""
    ok = camera_worker.replay_video()
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không có video kiểm thử đang nạp để phát lại.",
        )
    return {
        "capture_enabled": True,
        "source_type": "video",
        "video_name": camera_worker.current_video_name,
        "video_paused": False,
        "video_stop_reason": None,
    }


@router.post("/camera/stop")
def nurse_stop_camera() -> dict[str, object]:
    """Stop live camera/video capture and immediately release webcam/RTSP."""
    camera_worker.disable_capture()
    return {"capture_enabled": False, "source_type": None, "video_name": None}


@router.post("/demo/reset-logs")
async def nurse_reset_demo_logs() -> dict[str, object]:
    """Clear runtime incidents, orders, audit logs, pipeline logs & snapshots (demo reset)."""
    from app.db.enums import Stage1Status
    from app.db.reset_demo import reset_runtime_demo_data

    stats = reset_runtime_demo_data()
    camera_worker.set_stage1_status(Stage1Status.NORMAL)
    await ws_manager.broadcast("logs.cleared", stats)
    return {"ok": True, "deleted": stats}
