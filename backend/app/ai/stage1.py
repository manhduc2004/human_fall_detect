from __future__ import annotations

import logging
import math
import sys
from pathlib import Path
from typing import Any

from app.ai.interfaces import KinematicAnchors, Stage1Result
from app.ai.triage import compute_kinematic_anchors
from app.db.enums import Stage1Status

logger = logging.getLogger(__name__)


def _estimate_torso_length(pose: Any, min_conf: float = 0.10) -> float:
    """Estimate torso length (shoulder midpoint to hip midpoint) in pixels for InactivityGate."""
    if pose is None:
        return float("nan")
    try:
        import numpy as np

        p = np.asarray(pose, dtype=float)
        if p.shape != (17, 3):
            return float("nan")
        core = p[[5, 6, 11, 12]]
        if not (np.isfinite(core).all() and (core[:, 2] >= min_conf).all()):
            return float("nan")
        shoulder = core[:2, :2].mean(axis=0)
        hip = core[2:, :2].mean(axis=0)
        return float(np.linalg.norm(shoulder - hip))
    except Exception:
        return float("nan")


class Stage1Detector:
    """YOLOv8n-Pose + KinematicTrigger (RF) + InactivityGate (RF_PLUS_GATE mode from Stage 3)."""

    def __init__(self, e2e_root: Path) -> None:
        self.e2e_root = e2e_root
        self.ready = False
        self.device = "cpu"
        self._pose_model: Any = None
        self._trigger: Any = None
        self._gate: Any = None
        self._extract_kinematic_features: Any = None
        self._select_person: Any = None
        self._min_conf: float = 0.30
        self._hip_history: list[tuple[float, float, float]] = []
        self._candidate_rf_prob: float | None = None

    def load(self) -> bool:
        try:
            if not self.e2e_root.exists():
                logger.warning("Stage 1 artifact directory not found: %s", self.e2e_root)
                return False

            root_str = str(self.e2e_root)
            if root_str not in sys.path:
                sys.path.insert(0, root_str)

            import torch
            from ultralytics import YOLO
            from src.inactivity_gate import InactivityGate
            from src.kinematic_trigger import (
                KinematicTrigger,
                MIN_KEYPOINT_CONFIDENCE,
                extract_kinematic_features,
            )
            from src.test_urfd import select_person

            yolo_weights = self.e2e_root / "yolov8n-pose.pt"
            rf_weights = self.e2e_root / "models" / "model_rf_full.pkl"
            if not yolo_weights.is_file() or not rf_weights.is_file():
                logger.warning("Missing Stage 1 weights in %s", self.e2e_root)
                return False

            self.device = "0" if torch.cuda.is_available() else "cpu"
            self._pose_model = YOLO(str(yolo_weights))
            self._trigger = KinematicTrigger(rf_weights)
            self._gate = InactivityGate()
            self._extract_kinematic_features = extract_kinematic_features
            self._select_person = select_person
            self._min_conf = float(MIN_KEYPOINT_CONFIDENCE)
            self.ready = True
            logger.info("Stage 1 (RF_PLUS_GATE) loaded successfully on device=%s", self.device)
            return True
        except Exception as exc:
            logger.warning("Stage 1 unavailable (%s); continuing without crashing server.", exc)
            self.ready = False
            return False

    def reset_state(self) -> None:
        self._hip_history = []
        self._candidate_rf_prob = None
        if self._gate is not None:
            self._gate.reset()

    def infer_frame(self, frame_bgr: Any, timestamp: float) -> Stage1Result:
        if not self.ready or self._pose_model is None or self._trigger is None:
            return Stage1Result(
                status=Stage1Status.MODEL_UNAVAILABLE,
                gate_reason="Stage 1 model chưa sẵn sàng — vui lòng quan sát trực tiếp.",
            )

        try:
            h, w = frame_bgr.shape[:2]
            prediction = self._pose_model.predict(
                source=frame_bgr,
                conf=0.10,
                verbose=False,
                device=self.device,
            )[0]
            bbox, pose = self._select_person(prediction)

            if pose is None or bbox is None:
                features = {
                    name: float("nan")
                    for name in ("AR", "v_y", "theta_spine_deg", "d_head", "KAI")
                }
                pose_present = False
                kp_norm = [[0.0, 0.0, 0.0] for _ in range(17)]
                bbox_norm: list[float] | None = None
                anchors = KinematicAnchors()
            else:
                features, self._hip_history, pose_present = self._extract_kinematic_features(
                    bbox=bbox,
                    keypoints=pose,
                    timestamp=timestamp,
                    hip_history=self._hip_history,
                    min_confidence=self._min_conf,
                )
                kp_norm = [
                    [round(float(x / w), 4), round(float(y / h), 4), round(float(c), 3)]
                    for x, y, c in pose
                ]
                bx1, by1, bx2, by2 = (float(v) for v in bbox[:4])
                bbox_norm = [
                    round(max(0.0, min(1.0, bx1 / w)), 4),
                    round(max(0.0, min(1.0, by1 / h)), 4),
                    round(max(0.0, min(1.0, bx2 / w)), 4),
                    round(max(0.0, min(1.0, by2 / h)), 4),
                ]
                anchors = compute_kinematic_anchors(pose, min_conf=self._min_conf)

            event = self._trigger.update(features, pose_present)
            rf_prob = round(float(event["probability"]), 4) if event is not None else None
            rf_triggered = bool(event["candidate"]) if event is not None else False

            # Activate InactivityGate when RF triggers a candidate (RF_PLUS_GATE)
            if self._gate is not None:
                if rf_triggered and not self._gate.active_candidate:
                    self._gate.activate_candidate()
                    self._candidate_rf_prob = rf_prob

                if self._gate.active_candidate:
                    torso_len = _estimate_torso_length(pose, min_conf=self._gate.min_confidence)
                    confirmed, gate_status, metric = self._gate.update(pose, torso_len)

                    if confirmed:
                        used_rf = self._candidate_rf_prob if self._candidate_rf_prob is not None else rf_prob
                        self._candidate_rf_prob = None
                        metric_text = (
                            f"{metric:.3f}" if isinstance(metric, (int, float)) and math.isfinite(metric) else "N/A"
                        )
                        reason = (
                            f"RF + InactivityGate xác nhận tư thế nằm bất động "
                            f"(theta={anchors.theta_spine_deg}°, d_head={anchors.d_head}, motion={metric_text})"
                        )
                        return Stage1Result(
                            status=Stage1Status.FALL_CONFIRMED,
                            rf_score=used_rf,
                            candidate=True,
                            pose_present=pose_present,
                            gate_reason=reason,
                            anchors=anchors,
                            keypoints_norm=kp_norm,
                            bbox_norm=bbox_norm,
                        )

                    if gate_status in ("ADL_REJECTED", "POSE_INCOMPLETE") and not self._gate.active_candidate:
                        self._candidate_rf_prob = None
                        return Stage1Result(
                            status=Stage1Status.NORMAL,
                            rf_score=rf_prob,
                            candidate=False,
                            pose_present=pose_present,
                            gate_reason="",
                            anchors=anchors,
                            keypoints_norm=kp_norm,
                            bbox_norm=bbox_norm,
                        )

                    return Stage1Result(
                        status=Stage1Status.VERIFYING,
                        rf_score=self._candidate_rf_prob if self._candidate_rf_prob is not None else rf_prob,
                        candidate=False,
                        pose_present=pose_present,
                        gate_reason="InactivityGate đang xác minh trạng thái bất động...",
                        anchors=anchors,
                        keypoints_norm=kp_norm,
                        bbox_norm=bbox_norm,
                    )

            # Fallback if InactivityGate is somehow missing
            st = Stage1Status.FALL_CONFIRMED if rf_triggered else Stage1Status.NORMAL
            return Stage1Result(
                status=st,
                rf_score=rf_prob,
                candidate=rf_triggered,
                pose_present=pose_present,
                gate_reason=(
                    f"Phát hiện thay đổi tư thế đột ngột (theta={anchors.theta_spine_deg}°, d_head={anchors.d_head})"
                    if rf_triggered
                    else ""
                ),
                anchors=anchors,
                keypoints_norm=kp_norm,
                bbox_norm=bbox_norm,
            )
        except Exception as exc:
            logger.exception("Stage 1 inference error: %s", exc)
            return Stage1Result(
                status=Stage1Status.TIMEOUT,
                gate_reason="Cảnh báo AI Stage 1 tạm gián đoạn — vui lòng quan sát trực tiếp.",
            )
