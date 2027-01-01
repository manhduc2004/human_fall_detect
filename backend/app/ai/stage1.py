from __future__ import annotations

import logging
import sys
from pathlib import Path
from typing import Any

from app.ai.interfaces import KinematicAnchors, Stage1Result
from app.ai.triage import compute_kinematic_anchors
from app.db.enums import Stage1Status

logger = logging.getLogger(__name__)


class Stage1Detector:
    """YOLOv8n-Pose + KinematicTrigger (Random Forest) adapted from Stage3_Web_Demo/app.py."""

    def __init__(self, e2e_root: Path) -> None:
        self.e2e_root = e2e_root
        self.ready = False
        self.device = "cpu"
        self._pose_model: Any = None
        self._trigger: Any = None
        self._extract_kinematic_features: Any = None
        self._select_person: Any = None
        self._min_conf: float = 0.30
        self._hip_history: list[tuple[float, float, float]] = []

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
            self._extract_kinematic_features = extract_kinematic_features
            self._select_person = select_person
            self._min_conf = float(MIN_KEYPOINT_CONFIDENCE)
            self.ready = True
            logger.info("Stage 1 loaded successfully on device=%s", self.device)
            return True
        except Exception as exc:
            logger.warning("Stage 1 unavailable (%s); continuing without crashing server.", exc)
            self.ready = False
            return False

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
                anchors = compute_kinematic_anchors(pose, min_conf=self._min_conf)

            event = self._trigger.update(features, pose_present)
            if event is None:
                return Stage1Result(
                    status=Stage1Status.NORMAL,
                    rf_score=None,
                    candidate=False,
                    pose_present=pose_present,
                    anchors=anchors,
                    keypoints_norm=kp_norm,
                )

            rf_prob = round(float(event["probability"]), 4)
            is_candidate = bool(event["candidate"])
            st = Stage1Status.FALL_CONFIRMED if is_candidate else Stage1Status.NORMAL
            reason = (
                f"Phát hiện thay đổi tư thế đột ngột (theta={anchors.theta_spine_deg}°, d_head={anchors.d_head})"
                if is_candidate
                else ""
            )
            return Stage1Result(
                status=st,
                rf_score=rf_prob,
                candidate=is_candidate,
                pose_present=pose_present,
                gate_reason=reason,
                anchors=anchors,
                keypoints_norm=kp_norm,
            )
        except Exception as exc:
            logger.exception("Stage 1 inference error: %s", exc)
            return Stage1Result(
                status=Stage1Status.TIMEOUT,
                gate_reason="Cảnh báo AI Stage 1 tạm gián đoạn — vui lòng quan sát trực tiếp.",
            )
