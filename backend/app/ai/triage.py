from __future__ import annotations

import math
from typing import Any

from app.ai.interfaces import KinematicAnchors
from app.db.enums import IncidentPriority

HARD_SURFACES = {"Tile", "Wood", "Stair", "Concrete"}
SOFT_SURFACES = {"Bed", "Carpet_Mat", "Grass"}

SURFACE_DISPLAY_VI: dict[str, str] = {
    "Tile": "Sàn gạch (Tile)",
    "Wood": "Sàn gỗ (Wood)",
    "Stair": "Cầu thang (Stair)",
    "Concrete": "Sàn bê tông (Concrete)",
    "Bed": "Giường (Bed)",
    "Carpet_Mat": "Thảm / Đệm (Carpet_Mat)",
    "Grass": "Bãi cỏ (Grass)",
}


def format_surface_label_vi(surface: str | None) -> str | None:
    if not surface or surface == "UNRECOGNIZED":
        return None
    return SURFACE_DISPLAY_VI.get(surface, surface)


def classify_triage(surface: str | None) -> tuple[IncidentPriority, str]:
    """UI priority rule (not a medical diagnosis). Hard or unrecognized surface -> HIGH."""
    if surface in HARD_SURFACES:
        return (
            IncidentPriority.HIGH,
            f"Bề mặt cứng ({surface}): mức ưu tiên giao diện CAO — đề nghị Điều dưỡng kiểm tra trực tiếp.",
        )
    if surface in SOFT_SURFACES:
        return (
            IncidentPriority.MEDIUM,
            f"Bề mặt mềm ({surface}): mức ưu tiên giao diện TRUNG BÌNH — đề nghị Điều dưỡng kiểm tra trực tiếp.",
        )
    return (
        IncidentPriority.HIGH,
        "Chưa xác định rõ bề mặt: giữ mức ưu tiên giao diện CAO để đảm bảo an toàn, đề nghị Điều dưỡng kiểm tra trực tiếp.",
    )


def compute_kinematic_anchors(pose: Any, min_conf: float = 0.30) -> KinematicAnchors:
    """Extract spine inclination angle, lateral direction, and head-to-floor ratio from 17 COCO keypoints."""
    if pose is None:
        return KinematicAnchors()
    try:
        import numpy as np

        p = np.asarray(pose, dtype=float)

        def ok(idx: int) -> bool:
            return bool(np.isfinite(p[idx, :3]).all() and p[idx, 2] >= min_conf)

        theta: float | None = None
        d_head: float | None = None
        lateral = "trung tính"
        if ok(5) and ok(6) and ok(11) and ok(12):
            shoulder = (p[5, :2] + p[6, :2]) / 2.0
            hip = (p[11, :2] + p[12, :2]) / 2.0
            torso = float(np.linalg.norm(shoulder - hip))
            delta = shoulder - hip
            theta = round(math.degrees(math.atan2(abs(float(delta[0])), abs(float(delta[1])))), 1)
            if p[6, 1] > p[5, 1] + 8:
                lateral = "phải"
            elif p[5, 1] > p[6, 1] + 8:
                lateral = "trái"
            if torso > 1e-6 and ok(0) and ok(15) and ok(16):
                floor_y = max(float(p[15, 1]), float(p[16, 1]))
                d_head = round(float((floor_y - float(p[0, 1])) / torso), 2)
        return KinematicAnchors(theta_spine_deg=theta, d_head=d_head, lateral=lateral)
    except Exception:
        return KinematicAnchors()
