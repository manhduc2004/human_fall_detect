from __future__ import annotations

from datetime import date, datetime
from pydantic import BaseModel, ConfigDict

from app.db.enums import BedStatus, CameraProtocol, CameraStatus, FallRiskLevel


class RoomDTO(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    room_id: str
    room_code: str
    room_name: str
    building: str | None = None
    floor: str | None = None
    department: str | None = None
    created_at: datetime


class BedDTO(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    bed_id: str
    room_id: str
    bed_code: str
    bed_label: str
    status: BedStatus
    created_at: datetime


class CameraPublicDTO(BaseModel):
    """Excludes backend-only fields: stream_url_ref, roi_config."""

    model_config = ConfigDict(from_attributes=True)

    camera_id: str
    camera_code: str
    room_id: str
    bed_id: str | None = None
    stream_protocol: CameraProtocol
    resolution: str | None = None
    target_fps: int
    status: CameraStatus
    last_heartbeat_at: datetime | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class PatientBasicDTO(BaseModel):
    """Non-sensitive patient summary (excludes medical_summary and emergency_contact_*)."""

    model_config = ConfigDict(from_attributes=True)

    patient_id: str
    patient_code: str
    full_name: str
    dob: date | None = None
    gender: str | None = None
    fall_risk_level: FallRiskLevel
    primary_doctor_id: str | None = None
    is_demo_data: bool


class PatientDetailDTO(PatientBasicDTO):
    """Full patient profile (only returned on /patients/{id} endpoints)."""

    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None
    medical_summary: str | None = None
    created_at: datetime
    updated_at: datetime
