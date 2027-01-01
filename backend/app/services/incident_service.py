from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.ws_manager import ws_manager
from app.db.enums import (
    AuditAction,
    IncidentPriority,
    PipelineEventStatus,
    PipelineSource,
    Stage1Status,
    Stage2Status,
    UserRole,
    WorkflowStatus,
)
from app.db.models import Camera, Incident, IncidentAuditLog, Patient, User
from app.schemas.incident import IncidentPublicDTO
from app.services.audit_service import append_audit_log, log_pipeline_event


def serialize_incident(inc: Incident) -> IncidentPublicDTO:
    snapshot_url = f"/api/incidents/{inc.incident_id}/snapshot" if inc.snapshot_path else None
    return IncidentPublicDTO(
        incident_id=inc.incident_id,
        candidate_id=inc.candidate_id,
        camera_id=inc.camera_id,
        room_id=inc.room_id,
        bed_id=inc.bed_id,
        patient_id=inc.patient_id,
        detected_at=inc.detected_at,
        stream_timestamp_ms=inc.stream_timestamp_ms,
        stage1_status=inc.stage1_status,
        rf_score=inc.rf_score,
        gate_reason=inc.gate_reason,
        stage2_status=inc.stage2_status,
        surface_label=inc.surface_label,
        surface_confidence=inc.surface_confidence,
        surface_updated_at=inc.surface_updated_at,
        snapshot_url=snapshot_url,
        priority_level=inc.priority_level,
        workflow_status=inc.workflow_status,
        nurse_verified_fall=inc.nurse_verified_fall,
        false_alarm_reason=inc.false_alarm_reason,
        nurse_note=inc.nurse_note,
        acknowledged_by=inc.acknowledged_by,
        acknowledged_at=inc.acknowledged_at,
        verified_by=inc.verified_by,
        verified_at=inc.verified_at,
        escalated_to_doctor_id=inc.escalated_to_doctor_id,
        escalated_at=inc.escalated_at,
        resolved_by=inc.resolved_by,
        resolved_at=inc.resolved_at,
        created_at=inc.created_at,
        updated_at=inc.updated_at,
    )


def create_from_stage1(
    db: Session,
    *,
    camera: Camera,
    patient: Patient,
    event_key: str,
    candidate_id: str,
    stream_timestamp_ms: int,
    rf_score: float | None,
    gate_reason: str,
    snapshot_path: str | None,
    stage1_status: Stage1Status = Stage1Status.FALL_CONFIRMED,
    model_version_info: dict[str, Any] | None = None,
    extra_metadata: dict[str, Any] | None = None,
    broadcast: bool = True,
) -> tuple[Incident | None, bool]:
    """Create incident idempotently by event_key. Returns (incident, is_duplicate)."""
    now = datetime.now(timezone.utc)
    inc = Incident(
        event_key=event_key,
        candidate_id=candidate_id,
        camera_id=camera.camera_id,
        room_id=camera.room_id,
        bed_id=camera.bed_id,
        patient_id=patient.patient_id,
        detected_at=now,
        stream_timestamp_ms=stream_timestamp_ms,
        stage1_status=stage1_status,
        rf_score=rf_score,
        gate_reason=gate_reason,
        stage2_status=Stage2Status.PENDING_ANALYSIS,
        surface_label=None,
        surface_confidence=None,
        snapshot_path=snapshot_path,
        priority_level=IncidentPriority.HIGH,
        workflow_status=WorkflowStatus.PENDING,
        model_version_info=model_version_info or {"stage1": "yolov8n-pose+rf", "stage2": "florence2-fullft"},
    )
    db.add(inc)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(select(Incident).where(Incident.event_key == event_key))
        log_pipeline_event(
            db,
            source=PipelineSource.BACKEND,
            event_status=PipelineEventStatus.WARNING,
            event_code="DUPLICATE_EVENT",
            message=f"Blocked duplicate event_key={event_key}",
            camera_id=camera.camera_id,
            incident_id=existing.incident_id if existing else None,
            latency_ms=0,
            raw_payload={"event_key": event_key},
        )
        db.commit()
        return existing, True

    append_audit_log(
        db,
        incident_id=inc.incident_id,
        action=AuditAction.INCIDENT_CREATED,
        from_status=None,
        to_status=WorkflowStatus.PENDING,
        actor=None,
        note="Stage 1 xác nhận nghi ngờ té ngã — đang phân tích bề mặt (Stage 2).",
        metadata=extra_metadata or {},
    )
    log_pipeline_event(
        db,
        source=PipelineSource.STAGE1_AI,
        event_status=PipelineEventStatus.INFO,
        event_code="STAGE1_CONFIRMED",
        message="Incident created from Stage 1",
        camera_id=camera.camera_id,
        incident_id=inc.incident_id,
        latency_ms=0,
        raw_payload={"candidate_id": candidate_id, **(extra_metadata or {})},
    )
    db.commit()
    db.refresh(inc)

    if broadcast:
        dto = serialize_incident(inc).model_dump(mode="json")
        ws_manager.broadcast_threadsafe("incident.created", dto)
    return inc, False


def update_from_stage2(
    db: Session,
    *,
    incident_id: str,
    stage2_status: Stage2Status,
    surface_label: str | None = None,
    surface_confidence: float | None = None,
    priority_level: IncidentPriority | None = None,
    latency_ms: int | None = None,
    event_code: str = "STAGE2_COMPLETED",
    raw_payload: dict[str, Any] | None = None,
    broadcast: bool = True,
) -> Incident | None:
    """Asynchronously UPDATE the exact same incident_id with Stage 2 result (never creates a new incident)."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        return None

    now = datetime.now(timezone.utc)
    inc.stage2_status = stage2_status
    inc.surface_label = surface_label
    inc.surface_confidence = surface_confidence
    inc.surface_updated_at = now
    if priority_level is not None:
        inc.priority_level = priority_level
    inc.updated_at = now

    note = (
        f"Stage 2 cập nhật bề mặt: {surface_label}."
        if stage2_status == Stage2Status.COMPLETED and surface_label
        else f"Stage 2 kết thúc với trạng thái {stage2_status.value} — Chưa xác định bề mặt."
    )
    append_audit_log(
        db,
        incident_id=inc.incident_id,
        action=AuditAction.STAGE2_UPDATED,
        from_status=inc.workflow_status,
        to_status=inc.workflow_status,
        actor=None,
        note=note,
        metadata={"stage2_status": stage2_status.value},
    )

    ev_status = (
        PipelineEventStatus.INFO
        if stage2_status == Stage2Status.COMPLETED
        else PipelineEventStatus.TIMEOUT
        if stage2_status == Stage2Status.TIMEOUT
        else PipelineEventStatus.WARNING
    )
    log_pipeline_event(
        db,
        source=PipelineSource.STAGE2_AI,
        event_status=ev_status,
        event_code=event_code,
        message=note,
        camera_id=inc.camera_id,
        incident_id=inc.incident_id,
        latency_ms=latency_ms,
        raw_payload=raw_payload or {},
    )

    db.commit()
    db.refresh(inc)

    if broadcast:
        dto = serialize_incident(inc).model_dump(mode="json")
        ws_manager.broadcast_threadsafe("incident.stage2_updated", dto)
    return inc


def mute_or_unmute_incident(
    db: Session,
    *,
    incident_id: str,
    actor: User,
    mute: bool,
    note: str | None = None,
) -> Incident:
    """Log MUTED_ALERT / UNMUTED_ALERT ONLY — strictly NEVER changes workflow_status."""
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")

    append_audit_log(
        db,
        incident_id=inc.incident_id,
        action=AuditAction.MUTED_ALERT if mute else AuditAction.UNMUTED_ALERT,
        from_status=inc.workflow_status,
        to_status=inc.workflow_status,  # Unchanged!
        actor=actor,
        note=note
        or (
            "Tắt âm báo — KHÔNG tự xác nhận hay đóng sự cố."
            if mute
            else "Bật lại âm báo trên trạm trực."
        ),
    )
    db.commit()
    db.refresh(inc)
    return inc


def acknowledge_incident(
    db: Session,
    *,
    incident_id: str,
    nurse: User,
    nurse_note: str | None = None,
) -> Incident:
    if nurse.role != UserRole.NURSE:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Điều dưỡng được tiếp nhận.")
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")

    prev = inc.workflow_status
    if prev != WorkflowStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Sự cố đang ở trạng thái {prev.value}, không thể tiếp nhận lại.",
        )
    now = datetime.now(timezone.utc)
    inc.workflow_status = WorkflowStatus.ACKNOWLEDGED
    inc.acknowledged_by = nurse.user_id
    inc.acknowledged_at = now
    if nurse_note and nurse_note.strip():
        inc.nurse_note = nurse_note.strip()
    inc.updated_at = now

    append_audit_log(
        db,
        incident_id=inc.incident_id,
        action=AuditAction.ACKNOWLEDGED,
        from_status=prev,
        to_status=WorkflowStatus.ACKNOWLEDGED,
        actor=nurse,
        note="Điều dưỡng đã tiếp nhận cảnh báo.",
    )
    db.commit()
    db.refresh(inc)
    return inc


def _resolve_target_doctor(db: Session, inc: Incident, doctor_id: str | None = None) -> User | None:
    target_doctor: User | None = None
    if doctor_id:
        target_doctor = db.get(User, doctor_id)
    else:
        patient = db.get(Patient, inc.patient_id)
        if patient and patient.primary_doctor_id:
            target_doctor = db.get(User, patient.primary_doctor_id)
        if target_doctor is None:
            target_doctor = db.scalar(
                select(User).where(User.role == UserRole.DOCTOR, User.is_active.is_(True)).limit(1)
            )
    if target_doctor is None or target_doctor.role != UserRole.DOCTOR:
        return None
    return target_doctor


def verify_incident(
    db: Session,
    *,
    incident_id: str,
    nurse: User,
    decision: str,
    false_alarm_reason: str | None = None,
    nurse_note: str | None = None,
) -> Incident:
    if nurse.role != UserRole.NURSE:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Điều dưỡng được xác minh.")
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")

    prev = inc.workflow_status
    now = datetime.now(timezone.utc)
    if nurse_note and nurse_note.strip():
        inc.nurse_note = nurse_note.strip()
    if inc.acknowledged_by is None:
        inc.acknowledged_by = nurse.user_id
        inc.acknowledged_at = now
    inc.verified_by = nurse.user_id
    inc.verified_at = now
    inc.updated_at = now

    if decision == "FALSE_ALARM":
        if not false_alarm_reason or not false_alarm_reason.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Bắt buộc nhập lý do báo nhầm (false_alarm_reason).",
            )
        inc.workflow_status = WorkflowStatus.FALSE_ALARM
        inc.nurse_verified_fall = False
        inc.false_alarm_reason = false_alarm_reason.strip()
        inc.resolved_by = nurse.user_id
        inc.resolved_at = now
        append_audit_log(
            db,
            incident_id=inc.incident_id,
            action=AuditAction.MARKED_FALSE_ALARM,
            from_status=prev,
            to_status=WorkflowStatus.FALSE_ALARM,
            actor=nurse,
            note=f"Lý do: {inc.false_alarm_reason}",
        )
    else:
        target_doctor = _resolve_target_doctor(db, inc)
        if target_doctor is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không tìm thấy Bác sĩ hợp lệ để tự động chuyển ca.",
            )
        inc.nurse_verified_fall = True
        inc.workflow_status = WorkflowStatus.ESCALATED
        inc.escalated_to_doctor_id = target_doctor.user_id
        inc.escalated_at = now
        append_audit_log(
            db,
            incident_id=inc.incident_id,
            action=AuditAction.CONFIRMED_FALL,
            from_status=prev,
            to_status=WorkflowStatus.ESCALATED,
            actor=nurse,
            note=inc.nurse_note or "Điều dưỡng xác nhận ngã thực tế tại giường.",
        )
        append_audit_log(
            db,
            incident_id=inc.incident_id,
            action=AuditAction.ESCALATED_TO_DOCTOR,
            from_status=prev,
            to_status=WorkflowStatus.ESCALATED,
            actor=nurse,
            note=f"Tự động chuyển {target_doctor.full_name} đánh giá sau khi xác nhận ngã.",
        )

    db.commit()
    db.refresh(inc)
    return inc


def escalate_incident(
    db: Session,
    *,
    incident_id: str,
    nurse: User,
    nurse_note: str | None = None,
    doctor_id: str | None = None,
) -> Incident:
    if nurse.role != UserRole.NURSE:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Điều dưỡng được chuyển Bác sĩ.")
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")

    # Resolve target doctor and verify role == DOCTOR
    target_doctor = _resolve_target_doctor(db, inc, doctor_id=doctor_id)
    if target_doctor is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không tìm thấy Bác sĩ hợp lệ để chuyển ca.",
        )

    prev = inc.workflow_status
    now = datetime.now(timezone.utc)
    if nurse_note and nurse_note.strip():
        inc.nurse_note = nurse_note.strip()
    if inc.acknowledged_by is None:
        inc.acknowledged_by = nurse.user_id
        inc.acknowledged_at = now
    if inc.nurse_verified_fall is None:
        inc.nurse_verified_fall = True
    inc.workflow_status = WorkflowStatus.ESCALATED
    inc.escalated_to_doctor_id = target_doctor.user_id
    inc.escalated_at = now
    inc.updated_at = now

    append_audit_log(
        db,
        incident_id=inc.incident_id,
        action=AuditAction.ESCALATED_TO_DOCTOR,
        from_status=prev,
        to_status=WorkflowStatus.ESCALATED,
        actor=nurse,
        note=inc.nurse_note or f"Đã chuyển {target_doctor.full_name} đánh giá.",
    )
    db.commit()
    db.refresh(inc)
    return inc


def get_incident_audit_logs(db: Session, incident_id: str) -> list[IncidentAuditLog]:
    return list(
        db.scalars(
            select(IncidentAuditLog)
            .where(IncidentAuditLog.incident_id == incident_id)
            .order_by(IncidentAuditLog.created_at.asc())
        ).all()
    )
