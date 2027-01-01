from __future__ import annotations

import enum
from sqlalchemy import String, TypeDecorator
from sqlalchemy.dialects import postgresql


class UserRole(str, enum.Enum):
    NURSE = "NURSE"
    DOCTOR = "DOCTOR"


class CameraProtocol(str, enum.Enum):
    RTSP = "RTSP"
    USB = "USB"
    HTTP = "HTTP"
    WEBRTC = "WEBRTC"
    OTHER = "OTHER"


class CameraStatus(str, enum.Enum):
    ONLINE = "ONLINE"
    OFFLINE = "OFFLINE"
    RECONNECTING = "RECONNECTING"


class BedStatus(str, enum.Enum):
    OCCUPIED = "OCCUPIED"
    AVAILABLE = "AVAILABLE"
    MAINTENANCE = "MAINTENANCE"


class FallRiskLevel(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class Stage1Status(str, enum.Enum):
    NORMAL = "NORMAL"
    RF_CANDIDATE = "RF_CANDIDATE"
    VERIFYING = "VERIFYING"
    FALL_CONFIRMED = "FALL_CONFIRMED"
    TIMEOUT = "TIMEOUT"
    MODEL_UNAVAILABLE = "MODEL_UNAVAILABLE"


class Stage2Status(str, enum.Enum):
    NOT_STARTED = "NOT_STARTED"
    PENDING_ANALYSIS = "PENDING_ANALYSIS"
    COMPLETED = "COMPLETED"
    TIMEOUT = "TIMEOUT"
    MODEL_UNAVAILABLE = "MODEL_UNAVAILABLE"
    SKIPPED = "SKIPPED"


class IncidentPriority(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class WorkflowStatus(str, enum.Enum):
    PENDING = "PENDING"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    FALSE_ALARM = "FALSE_ALARM"
    ESCALATED = "ESCALATED"
    ORDER_ISSUED = "ORDER_ISSUED"
    RESOLVED = "RESOLVED"


class OrderStatus(str, enum.Enum):
    ISSUED = "ISSUED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class AuditAction(str, enum.Enum):
    INCIDENT_CREATED = "INCIDENT_CREATED"
    STAGE2_UPDATED = "STAGE2_UPDATED"
    MUTED_ALERT = "MUTED_ALERT"
    UNMUTED_ALERT = "UNMUTED_ALERT"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    MARKED_FALSE_ALARM = "MARKED_FALSE_ALARM"
    CONFIRMED_FALL = "CONFIRMED_FALL"
    ESCALATED_TO_DOCTOR = "ESCALATED_TO_DOCTOR"
    DOCTOR_ORDER_ADDED = "DOCTOR_ORDER_ADDED"
    ORDER_UPDATED = "ORDER_UPDATED"
    ORDER_CANCELLED = "ORDER_CANCELLED"
    ORDER_COMPLETED = "ORDER_COMPLETED"
    RESOLVED = "RESOLVED"
    NOTE_UPDATED = "NOTE_UPDATED"


class PipelineSource(str, enum.Enum):
    CAMERA = "CAMERA"
    STAGE1_AI = "STAGE1_AI"
    STAGE2_AI = "STAGE2_AI"
    BACKEND = "BACKEND"


class PipelineEventStatus(str, enum.Enum):
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"
    TIMEOUT = "TIMEOUT"


class _SQLiteEnum(TypeDecorator):
    """Preserves Python Enum instances when running isolated SQLite tests."""

    impl = String(64)
    cache_ok = True

    def __init__(self, enum_cls: type[enum.Enum]) -> None:
        super().__init__()
        self._enum_cls = enum_cls

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return value.value if isinstance(value, enum.Enum) else str(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return value if isinstance(value, self._enum_cls) else self._enum_cls(value)


def pg_enum(enum_cls: type[enum.Enum], pg_name: str):
    """Map PostgreSQL ENUM with create_type=False (and Enum-preserving fallback for SQLite unit tests)."""
    return postgresql.ENUM(
        enum_cls,
        name=pg_name,
        create_type=False,
        values_callable=lambda obj: [e.value for e in obj],
    ).with_variant(_SQLiteEnum(enum_cls), "sqlite")
