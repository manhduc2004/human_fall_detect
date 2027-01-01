from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.db.enums import IncidentPriority, Stage1Status, Stage2Status


@dataclass
class KinematicAnchors:
    theta_spine_deg: float | None = None
    d_head: float | None = None
    lateral: str = "không rõ"

    def to_dict(self) -> dict[str, Any]:
        return {
            "theta_spine_deg": self.theta_spine_deg,
            "d_head": self.d_head,
            "lateral": self.lateral,
        }


@dataclass
class Stage1Result:
    status: Stage1Status
    rf_score: float | None = None
    candidate: bool = False
    pose_present: bool = False
    gate_reason: str = ""
    anchors: KinematicAnchors = field(default_factory=KinematicAnchors)
    keypoints_norm: list[list[float]] = field(default_factory=list)
    bbox_norm: list[float] | None = None


@dataclass
class Stage2Result:
    status: Stage2Status
    surface_label: str | None = None
    surface_confidence: float | None = None
    priority_level: IncidentPriority = IncidentPriority.HIGH
    latency_ms: int = 0
    raw_surface_output: str | None = None
    strict_prediction: str | None = None
    error_message: str | None = None


@dataclass
class Stage2Job:
    incident_id: str
    frame_bgr: Any = None
    snapshot_path: str | None = None
    simulate_timeout: bool = False
