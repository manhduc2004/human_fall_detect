from __future__ import annotations

from pydantic import BaseModel, Field

from app.db.enums import Stage1Status
from app.schemas.auth import UserPublicDTO
from app.schemas.common import BedDTO, CameraPublicDTO, PatientBasicDTO, PatientDetailDTO, RoomDTO
from app.schemas.incident import AuditLogDTO, IncidentPublicDTO
from app.schemas.order import DoctorOrderDTO


class NurseOverviewDTO(BaseModel):
    room: RoomDTO
    bed: BedDTO
    camera: CameraPublicDTO
    patient: PatientBasicDTO
    pending_incidents_count: int
    issued_orders_count: int
    total_incidents_count: int


class NurseMonitorDTO(BaseModel):
    room: RoomDTO
    bed: BedDTO
    camera: CameraPublicDTO
    patient: PatientBasicDTO
    primary_doctor: UserPublicDTO | None = None
    assigned_nurse: UserPublicDTO | None = None
    live_stage1_status: Stage1Status
    active_incident: IncidentPublicDTO | None = None
    timeline_logs: list[AuditLogDTO] = Field(default_factory=list)


class DoctorOverviewDTO(BaseModel):
    escalated_count: int
    order_issued_count: int
    resolved_count: int
    total_incidents_count: int


class DoctorCaseDetailDTO(BaseModel):
    room: RoomDTO
    bed: BedDTO
    patient: PatientBasicDTO
    incident: IncidentPublicDTO
    orders: list[DoctorOrderDTO] = Field(default_factory=list)
    audit_logs: list[AuditLogDTO] = Field(default_factory=list)


class PatientProfileResponseDTO(BaseModel):
    room: RoomDTO
    bed: BedDTO
    camera: CameraPublicDTO
    patient: PatientDetailDTO
    primary_doctor: UserPublicDTO | None = None
    assigned_nurse: UserPublicDTO | None = None
    incidents: list[IncidentPublicDTO] = Field(default_factory=list)
    orders: list[DoctorOrderDTO] = Field(default_factory=list)


class HealthResponseDTO(BaseModel):
    status: str
    database_ok: bool
    ai_mode: str
    vlm_ready: bool
    camera_status: str
    camera_capture_enabled: bool = False
    worker_running: bool
    queue_depth: int
