from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.db.enums import (
    AuditAction,
    IncidentPriority,
    Stage1Status,
    Stage2Status,
    WorkflowStatus,
)


class AuditLogDTO(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    audit_id: str
    incident_id: str
    actor_id: str | None = None
    actor_name: str | None = None
    actor_role_snapshot: str
    action: AuditAction
    from_status: WorkflowStatus | None = None
    to_status: WorkflowStatus
    note: str | None = None
    created_at: datetime


class IncidentPublicDTO(BaseModel):
    """Excludes backend-only fields: event_key, model_version_info."""

    model_config = ConfigDict(from_attributes=True)

    incident_id: str
    candidate_id: str | None = None
    camera_id: str
    room_id: str
    bed_id: str | None = None
    patient_id: str

    detected_at: datetime
    stream_timestamp_ms: int

    stage1_status: Stage1Status
    rf_score: float | None = None
    gate_reason: str | None = None

    stage2_status: Stage2Status
    surface_label: str | None = None
    surface_confidence: float | None = None
    surface_updated_at: datetime | None = None

    snapshot_url: str | None = None
    priority_level: IncidentPriority
    workflow_status: WorkflowStatus

    nurse_verified_fall: bool | None = None
    false_alarm_reason: str | None = None
    nurse_note: str | None = None

    acknowledged_by: str | None = None
    acknowledged_at: datetime | None = None
    verified_by: str | None = None
    verified_at: datetime | None = None
    escalated_to_doctor_id: str | None = None
    escalated_at: datetime | None = None
    resolved_by: str | None = None
    resolved_at: datetime | None = None

    created_at: datetime
    updated_at: datetime


class IncidentWithAuditDTO(IncidentPublicDTO):
    audit_logs: list[AuditLogDTO] = Field(default_factory=list)


class AcknowledgeRequest(BaseModel):
    nurse_note: str | None = None


class VerifyIncidentRequest(BaseModel):
    decision: Literal["CONFIRMED_FALL", "FALSE_ALARM"]
    false_alarm_reason: str | None = None
    nurse_note: str | None = None

    @model_validator(mode="after")
    def validate_false_alarm_reason(self) -> "VerifyIncidentRequest":
        if self.decision == "FALSE_ALARM":
            if not self.false_alarm_reason or not self.false_alarm_reason.strip():
                raise ValueError("Bắt buộc nhập lý do báo nhầm (false_alarm_reason).")
        return self


class EscalateRequest(BaseModel):
    nurse_note: str | None = None
    doctor_id: str | None = None


class MuteRequest(BaseModel):
    note: str | None = None
