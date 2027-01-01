from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.enums import (
    AuditAction,
    BedStatus,
    CameraProtocol,
    CameraStatus,
    FallRiskLevel,
    IncidentPriority,
    OrderStatus,
    PipelineEventStatus,
    PipelineSource,
    Stage1Status,
    Stage2Status,
    UserRole,
    WorkflowStatus,
    pg_enum,
)


def _uuid_str() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


UUID_COL = PGUUID(as_uuid=False).with_variant(String(36), "sqlite")
JSONB_COL = JSONB().with_variant(JSON(), "sqlite")


class User(Base):
    __tablename__ = "users"

    user_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[UserRole] = mapped_column(pg_enum(UserRole, "user_role"), nullable=False, index=True)
    department: Mapped[str | None] = mapped_column(String(120), nullable=True)
    specialty: Mapped[str | None] = mapped_column(String(120), nullable=True)
    internal_ext: Mapped[str | None] = mapped_column(String(32), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    shift_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class Room(Base):
    __tablename__ = "rooms"

    room_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    room_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    room_name: Mapped[str] = mapped_column(String(120), nullable=False)
    building: Mapped[str | None] = mapped_column(String(64), nullable=True)
    floor: Mapped[str | None] = mapped_column(String(32), nullable=True)
    department: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)


class Bed(Base):
    __tablename__ = "beds"
    __table_args__ = (UniqueConstraint("room_id", "bed_code", name="uq_beds_room_code"),)

    bed_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    room_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("rooms.room_id"), nullable=False, index=True)
    bed_code: Mapped[str] = mapped_column(String(32), nullable=False)
    bed_label: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[BedStatus] = mapped_column(
        pg_enum(BedStatus, "bed_status"), nullable=False, default=BedStatus.OCCUPIED
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)


class Camera(Base):
    __tablename__ = "cameras"
    __table_args__ = (CheckConstraint("target_fps > 0", name="chk_camera_target_fps"),)

    camera_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    camera_code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    room_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("rooms.room_id"), nullable=False, index=True)
    bed_id: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("beds.bed_id"), nullable=True, index=True)
    stream_protocol: Mapped[CameraProtocol] = mapped_column(
        pg_enum(CameraProtocol, "camera_protocol"), nullable=False, default=CameraProtocol.RTSP
    )
    stream_url_ref: Mapped[str] = mapped_column(String(255), nullable=False)
    resolution: Mapped[str | None] = mapped_column(String(32), nullable=True)
    target_fps: Mapped[int] = mapped_column(Integer, nullable=False, default=25)
    roi_config: Mapped[dict[str, Any] | None] = mapped_column(JSONB_COL, nullable=True)
    status: Mapped[CameraStatus] = mapped_column(
        pg_enum(CameraStatus, "camera_status"), nullable=False, default=CameraStatus.OFFLINE
    )
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class Patient(Base):
    __tablename__ = "patients"

    patient_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    patient_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    dob: Mapped[date | None] = mapped_column(Date, nullable=True)
    gender: Mapped[str | None] = mapped_column(String(24), nullable=True)
    fall_risk_level: Mapped[FallRiskLevel] = mapped_column(
        pg_enum(FallRiskLevel, "fall_risk_level"), nullable=False, default=FallRiskLevel.HIGH
    )
    primary_doctor_id: Mapped[str | None] = mapped_column(
        UUID_COL, ForeignKey("users.user_id"), nullable=True, index=True
    )
    emergency_contact_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    medical_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo_data: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class PatientBedAssignment(Base):
    __tablename__ = "patient_bed_assignments"
    __table_args__ = (
        CheckConstraint("released_at IS NULL OR released_at >= assigned_at", name="chk_patient_bed_dates"),
        Index("uq_active_bed", "bed_id", unique=True, postgresql_where=text("is_active = true")),
        Index("uq_active_patient_bed", "patient_id", unique=True, postgresql_where=text("is_active = true")),
    )

    assignment_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    patient_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("patients.patient_id"), nullable=False)
    bed_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("beds.bed_id"), nullable=False)
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class CareAssignment(Base):
    __tablename__ = "care_assignments"
    __table_args__ = (
        CheckConstraint("ended_at IS NULL OR ended_at >= started_at", name="chk_care_dates"),
        Index(
            "uq_active_care_pair",
            "patient_id",
            "nurse_id",
            unique=True,
            postgresql_where=text("is_active = true"),
        ),
    )

    care_assignment_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    patient_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("patients.patient_id"), nullable=False)
    nurse_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=False)
    shift_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint(
            "workflow_status <> 'FALSE_ALARM' OR (false_alarm_reason IS NOT NULL AND length(trim(false_alarm_reason)) > 0)",
            name="chk_false_alarm_reason",
        ),
        CheckConstraint("rf_score IS NULL OR (rf_score >= 0 AND rf_score <= 1)", name="chk_rf_score_range"),
        CheckConstraint(
            "surface_confidence IS NULL OR (surface_confidence >= 0 AND surface_confidence <= 1)",
            name="chk_surface_conf_range",
        ),
    )

    incident_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    event_key: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    candidate_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    camera_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("cameras.camera_id"), nullable=False, index=True)
    room_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("rooms.room_id"), nullable=False, index=True)
    bed_id: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("beds.bed_id"), nullable=True, index=True)
    patient_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("patients.patient_id"), nullable=False, index=True)

    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow, index=True)
    stream_timestamp_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    stage1_status: Mapped[Stage1Status] = mapped_column(
        pg_enum(Stage1Status, "stage1_status"), nullable=False, default=Stage1Status.FALL_CONFIRMED
    )
    rf_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    gate_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    stage2_status: Mapped[Stage2Status] = mapped_column(
        pg_enum(Stage2Status, "stage2_status"), nullable=False, default=Stage2Status.PENDING_ANALYSIS
    )
    surface_label: Mapped[str | None] = mapped_column(String(64), nullable=True)
    surface_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    surface_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    snapshot_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority_level: Mapped[IncidentPriority] = mapped_column(
        pg_enum(IncidentPriority, "incident_priority"), nullable=False, default=IncidentPriority.HIGH
    )
    workflow_status: Mapped[WorkflowStatus] = mapped_column(
        pg_enum(WorkflowStatus, "workflow_status"), nullable=False, default=WorkflowStatus.PENDING, index=True
    )

    nurse_verified_fall: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    false_alarm_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    nurse_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    acknowledged_by: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verified_by: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    escalated_to_doctor_id: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=True)
    escalated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_by: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    model_version_info: Mapped[dict[str, Any] | None] = mapped_column(JSONB_COL, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class DoctorOrder(Base):
    __tablename__ = "doctor_orders"

    order_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    incident_id: Mapped[str] = mapped_column(
        UUID_COL, ForeignKey("incidents.incident_id"), nullable=False, index=True
    )
    patient_id: Mapped[str] = mapped_column(
        UUID_COL, ForeignKey("patients.patient_id"), nullable=False, index=True
    )
    doctor_id: Mapped[str] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=False, index=True)
    assessment_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    order_content: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[OrderStatus] = mapped_column(
        pg_enum(OrderStatus, "order_status"), nullable=False, default=OrderStatus.ISSUED, index=True
    )
    executed_by_nurse_id: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=True)
    executed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    execution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class IncidentAuditLog(Base):
    __tablename__ = "incident_audit_logs"
    __table_args__ = (
        CheckConstraint(
            "actor_role_snapshot IN ('NURSE', 'DOCTOR', 'SYSTEM')",
            name="chk_actor_role_snapshot",
        ),
    )

    audit_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    incident_id: Mapped[str] = mapped_column(
        UUID_COL, ForeignKey("incidents.incident_id"), nullable=False, index=True
    )
    actor_id: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("users.user_id"), nullable=True)
    actor_role_snapshot: Mapped[str] = mapped_column(String(24), nullable=False)
    action: Mapped[AuditAction] = mapped_column(pg_enum(AuditAction, "audit_action"), nullable=False)
    from_status: Mapped[WorkflowStatus | None] = mapped_column(
        pg_enum(WorkflowStatus, "workflow_status"), nullable=True
    )
    to_status: Mapped[WorkflowStatus] = mapped_column(pg_enum(WorkflowStatus, "workflow_status"), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    extra_metadata: Mapped[dict[str, Any] | None] = mapped_column("metadata", JSONB_COL, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow, index=True)


class AiPipelineLog(Base):
    __tablename__ = "ai_pipeline_logs"
    __table_args__ = (
        CheckConstraint("latency_ms IS NULL OR latency_ms >= 0", name="chk_pipeline_latency_ms"),
    )

    log_id: Mapped[str] = mapped_column(UUID_COL, primary_key=True, default=_uuid_str)
    camera_id: Mapped[str | None] = mapped_column(UUID_COL, ForeignKey("cameras.camera_id"), nullable=True, index=True)
    incident_id: Mapped[str | None] = mapped_column(
        UUID_COL, ForeignKey("incidents.incident_id"), nullable=True, index=True
    )
    source: Mapped[PipelineSource] = mapped_column(pg_enum(PipelineSource, "pipeline_source"), nullable=False)
    event_status: Mapped[PipelineEventStatus] = mapped_column(
        pg_enum(PipelineEventStatus, "pipeline_event_status"), nullable=False
    )
    event_code: Mapped[str] = mapped_column(String(64), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    raw_payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB_COL, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow, index=True)
