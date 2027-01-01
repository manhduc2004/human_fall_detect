from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.db.enums import (
    AuditAction,
    PipelineEventStatus,
    PipelineSource,
    WorkflowStatus,
)
from app.db.models import AiPipelineLog, IncidentAuditLog, User
from app.schemas.incident import AuditLogDTO


def append_audit_log(
    db: Session,
    *,
    incident_id: str,
    action: AuditAction,
    from_status: WorkflowStatus | None,
    to_status: WorkflowStatus,
    actor: User | None = None,
    note: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> IncidentAuditLog:
    """Append-only writer to incident_audit_logs."""
    role_snapshot = actor.role.value if actor is not None else "SYSTEM"
    row = IncidentAuditLog(
        incident_id=incident_id,
        actor_id=actor.user_id if actor is not None else None,
        actor_role_snapshot=role_snapshot,
        action=action,
        from_status=from_status,
        to_status=to_status,
        note=note,
        extra_metadata=metadata or {},
    )
    db.add(row)
    db.flush()
    return row


def log_pipeline_event(
    db: Session,
    *,
    source: PipelineSource,
    event_status: PipelineEventStatus,
    event_code: str,
    message: str | None = None,
    camera_id: str | None = None,
    incident_id: str | None = None,
    latency_ms: int | None = None,
    raw_payload: dict[str, Any] | None = None,
) -> AiPipelineLog:
    """Internal backend-only AI/camera pipeline log writer (never exposed to UI)."""
    row = AiPipelineLog(
        camera_id=camera_id,
        incident_id=incident_id,
        source=source,
        event_status=event_status,
        event_code=event_code,
        message=message,
        latency_ms=latency_ms,
        raw_payload=raw_payload or {},
    )
    db.add(row)
    db.flush()
    return row


def serialize_audit_logs(db: Session, logs: list[IncidentAuditLog]) -> list[AuditLogDTO]:
    actor_ids = {log.actor_id for log in logs if log.actor_id}
    users_by_id: dict[str, str] = {}
    if actor_ids:
        for uid_val in actor_ids:
            u = db.get(User, uid_val)
            if u:
                users_by_id[uid_val] = u.full_name

    result: list[AuditLogDTO] = []
    for log in logs:
        result.append(
            AuditLogDTO(
                audit_id=log.audit_id,
                incident_id=log.incident_id,
                actor_id=log.actor_id,
                actor_name=users_by_id.get(log.actor_id, "Hệ thống AI")
                if log.actor_id
                else "Hệ thống AI",
                actor_role_snapshot=log.actor_role_snapshot,
                action=log.action,
                from_status=log.from_status,
                to_status=log.to_status,
                note=log.note,
                created_at=log.created_at,
            )
        )
    return result
