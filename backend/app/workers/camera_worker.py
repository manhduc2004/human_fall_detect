from __future__ import annotations

import logging
import os
import threading
import time
from collections.abc import Generator
from typing import Any, Callable
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.interfaces import Stage2Job
from app.ai.stage1 import Stage1Detector
from app.core.config import Settings
from app.core.ws_manager import ws_manager
from app.db.enums import (
    CameraStatus,
    PipelineEventStatus,
    PipelineSource,
    Stage1Status,
)
from app.db.models import Camera, Patient, PatientBedAssignment
from app.services import audit_service, camera_service, incident_service
from app.workers.stage2_queue import Stage2QueueWorker

logger = logging.getLogger(__name__)


class CameraRuntimeWorker:
    """Dedicated camera capture + Stage 1 inference worker (latest-frame-only slot)."""

    def __init__(
        self,
        session_factory: Callable[[], Session],
        settings: Settings,
        stage2_worker: Stage2QueueWorker,
    ) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._stage2_worker = stage2_worker
        self._stop_event = threading.Event()
        self._capture_enabled = threading.Event()
        if self._settings.CAMERA_AUTO_START:
            self._capture_enabled.set()
        self._threads: list[threading.Thread] = []

        # Latest-frame-only slot
        self._frame_lock = threading.Lock()
        self._latest_frame: Any = None
        self._latest_annotated_frame: Any = None
        self._latest_frame_ts: float = 0.0
        self._frame_seq: int = 0

        self.live_stage1_status: Stage1Status = Stage1Status.NORMAL
        self.running: bool = False
        self._start_ts: float = time.monotonic()

    def start(self) -> None:
        if self.running:
            return
        self._stop_event.clear()
        self._start_ts = time.monotonic()
        self.running = True

        if self._settings.AI_MODE == "live":
            t_cam = threading.Thread(target=self._live_capture_loop, name="camera-capture", daemon=True)
            t_s1 = threading.Thread(target=self._live_stage1_loop, name="stage1-worker", daemon=True)
            self._threads = [t_cam, t_s1]
        else:
            t_hb = threading.Thread(target=self._mock_heartbeat_loop, name="mock-cam-hb", daemon=True)
            self._threads = [t_hb]

        for t in self._threads:
            t.start()

    def stop(self) -> None:
        self._stop_event.set()
        for t in self._threads:
            if t.is_alive():
                t.join(timeout=3.0)
        self._threads = []
        self.running = False

    @property
    def is_capture_enabled(self) -> bool:
        return self._capture_enabled.is_set()

    def enable_capture(self) -> None:
        """Start capturing from the camera after explicit user consent."""
        self._start_ts = time.monotonic()
        self._capture_enabled.set()
        if self._settings.AI_MODE != "live":
            with self._session_factory() as db:
                cam = camera_service.get_primary_camera(db)
                if cam:
                    camera_service.update_camera_status(
                        db,
                        cam,
                        CameraStatus.ONLINE,
                        event_code="CAM_CONSENT_GRANTED",
                        message="Người dùng đã cấp quyền bật camera (AI_MODE=mock).",
                    )

    def disable_capture(self) -> None:
        """Stop capturing immediately and release camera hardware."""
        self._capture_enabled.clear()
        with self._frame_lock:
            self._latest_frame = None
            self._latest_annotated_frame = None
        self.set_stage1_status(Stage1Status.NORMAL)
        with self._session_factory() as db:
            cam = camera_service.get_primary_camera(db)
            if cam:
                camera_service.update_camera_status(
                    db,
                    cam,
                    CameraStatus.OFFLINE,
                    event_code="CAM_STOPPED_BY_USER",
                    message="Người dùng đã tắt camera.",
                )

    def set_stage1_status(self, st: Stage1Status, *, broadcast: bool = True) -> None:
        if self.live_stage1_status == st:
            return
        self.live_stage1_status = st
        if broadcast:
            ws_manager.broadcast_threadsafe("stage1.status", {"stage1_status": st.value})

    def _resolve_stream_source(self, camera: Camera) -> str | int:
        # Read actual URL/device from environment variable named in cameras.stream_url_ref
        env_key = camera.stream_url_ref
        raw = os.getenv(env_key) or getattr(self._settings, env_key, None) or self._settings.CAM_P01_G01_STREAM_URL
        raw_str = str(raw).strip()
        return int(raw_str) if raw_str.isdigit() else raw_str

    def _mock_heartbeat_loop(self) -> None:
        interval = max(2, self._settings.CAMERA_HEARTBEAT_SECONDS)
        while not self._stop_event.is_set():
            try:
                with self._session_factory() as db:
                    cam = camera_service.get_primary_camera(db)
                    if cam and cam.status == CameraStatus.ONLINE:
                        camera_service.heartbeat_camera(db, cam)
            except Exception as exc:
                logger.debug("Mock heartbeat skipped: %s", exc)
            self._stop_event.wait(interval)

    def _live_capture_loop(self) -> None:
        try:
            import cv2
        except ImportError:
            logger.warning("opencv-python not installed; live camera capture disabled.")
            return

        last_hb = 0.0
        while not self._stop_event.is_set():
            # Strictly wait until the user explicitly grants camera permission
            if not self._capture_enabled.is_set():
                self._stop_event.wait(0.25)
                continue

            with self._session_factory() as db:
                cam = camera_service.get_primary_camera(db)
                if cam is None:
                    self._stop_event.wait(3.0)
                    continue
                cam_id = cam.camera_id
                source = self._resolve_stream_source(cam)

            cap = cv2.VideoCapture(source)
            if not cap.isOpened():
                with self._session_factory() as db:
                    c = db.get(Camera, cam_id)
                    if c and c.status != CameraStatus.OFFLINE:
                        camera_service.update_camera_status(
                            db,
                            c,
                            CameraStatus.OFFLINE,
                            event_code="CAM_DISCONNECTED",
                            message="Không thể mở luồng camera trực tiếp.",
                        )
                self._stop_event.wait(3.0)
                if self._capture_enabled.is_set():
                    with self._session_factory() as db:
                        c = db.get(Camera, cam_id)
                        if c and c.status == CameraStatus.OFFLINE:
                            camera_service.update_camera_status(
                                db,
                                c,
                                CameraStatus.RECONNECTING,
                                event_code="CAM_RECONNECTING",
                                message="Đang thử kết nối lại camera...",
                            )
                continue

            with self._session_factory() as db:
                c = db.get(Camera, cam_id)
                if c:
                    camera_service.update_camera_status(
                        db,
                        c,
                        CameraStatus.ONLINE,
                        event_code="CAM_RECONNECTED",
                        message="Camera đã kết nối luồng trực tiếp.",
                    )

            try:
                while not self._stop_event.is_set() and self._capture_enabled.is_set():
                    ok, frame = cap.read()
                    if not ok:
                        with self._session_factory() as db:
                            c = db.get(Camera, cam_id)
                            if c:
                                camera_service.update_camera_status(
                                    db,
                                    c,
                                    CameraStatus.OFFLINE,
                                    event_code="CAM_DISCONNECTED",
                                    message="Mất tín hiệu frame từ camera.",
                                )
                        break

                    now = time.perf_counter()
                    with self._frame_lock:
                        self._latest_frame = frame
                        self._latest_frame_ts = now
                        self._frame_seq += 1

                    if now - last_hb >= self._settings.CAMERA_HEARTBEAT_SECONDS:
                        last_hb = now
                        with self._session_factory() as db:
                            c = db.get(Camera, cam_id)
                            if c:
                                camera_service.heartbeat_camera(db, c)
            finally:
                cap.release()
                self._stop_event.wait(2.0)

    def _live_stage1_loop(self) -> None:
        detector = Stage1Detector(self._settings.e2e_root_path)
        if not detector.load():
            self.set_stage1_status(Stage1Status.MODEL_UNAVAILABLE)
            with self._session_factory() as db:
                cam = camera_service.get_primary_camera(db)
                audit_service.log_pipeline_event(
                    db,
                    source=PipelineSource.STAGE1_AI,
                    event_status=PipelineEventStatus.ERROR,
                    event_code="STAGE1_MODEL_UNAVAILABLE",
                    message="Không thể nạp model Stage 1 (YOLOv8n-Pose / RF).",
                    camera_id=cam.camera_id if cam else None,
                )
                db.commit()
            return

        last_seq = -1
        frame_count = 0
        rf_was_high = False
        last_trigger_frame = -10**9
        # Pending snapshots: (due_frame, candidate_id, rf_score, gate_reason, anchors_dict)
        pending_snapshots: list[tuple[int, str, float | None, str, dict[str, Any]]] = []

        while not self._stop_event.is_set():
            if not self._capture_enabled.is_set():
                time.sleep(0.2)
                continue
            with self._frame_lock:
                if self._latest_frame is None or self._frame_seq == last_seq:
                    frame = None
                    ts = 0.0
                else:
                    frame = self._latest_frame.copy()
                    ts = self._latest_frame_ts
                    last_seq = self._frame_seq

            if frame is None:
                time.sleep(0.01)
                continue

            frame_count += 1
            res = detector.infer_frame(frame, ts)
            annotated = self._draw_pose_overlay(frame, res)
            with self._frame_lock:
                self._latest_annotated_frame = annotated

            if res.status in (Stage1Status.TIMEOUT, Stage1Status.MODEL_UNAVAILABLE):
                self.set_stage1_status(res.status)
                continue

            if res.candidate:
                self.set_stage1_status(Stage1Status.RF_CANDIDATE)
                if not rf_was_high and (frame_count - last_trigger_frame >= 60):
                    last_trigger_frame = frame_count
                    cand_id = f"cand-{uuid4().hex[:8]}"
                    pending_snapshots.append(
                        (
                            frame_count + 10,
                            cand_id,
                            res.rf_score,
                            res.gate_reason,
                            res.anchors.to_dict(),
                        )
                    )
                    self.set_stage1_status(Stage1Status.VERIFYING)
            else:
                if not pending_snapshots:
                    self.set_stage1_status(Stage1Status.NORMAL)
            rf_was_high = res.candidate

            for item in list(pending_snapshots):
                due_frame, cand_id, rf_score, gate_reason, anchors_dict = item
                if frame_count < due_frame:
                    continue
                pending_snapshots.remove(item)
                self._commit_live_incident(frame, cand_id, rf_score, gate_reason, anchors_dict)

    def _commit_live_incident(
        self,
        frame_bgr: Any,
        candidate_id: str,
        rf_score: float | None,
        gate_reason: str,
        anchors_dict: dict[str, Any],
    ) -> None:
        snapshot_filename = f"{candidate_id}.jpg"
        snapshot_full = self._settings.snapshots_dir / snapshot_filename
        saved_name: str | None = None
        try:
            import cv2

            if cv2.imwrite(str(snapshot_full), frame_bgr):
                saved_name = snapshot_filename
        except Exception as exc:
            logger.warning("Failed to save snapshot JPEG: %s", exc)

        stream_ms = int((time.monotonic() - self._start_ts) * 1000)

        with self._session_factory() as db:
            cam = camera_service.get_primary_camera(db)
            if cam is None:
                return
            pba = db.scalar(
                select(PatientBedAssignment).where(
                    PatientBedAssignment.bed_id == cam.bed_id,
                    PatientBedAssignment.is_active.is_(True),
                )
            )
            patient = db.get(Patient, pba.patient_id) if pba else db.scalar(select(Patient).limit(1))
            if patient is None:
                return

            event_key = f"{cam.camera_code}:{candidate_id}"
            inc, is_dup = incident_service.create_from_stage1(
                db,
                camera=cam,
                patient=patient,
                event_key=event_key,
                candidate_id=candidate_id,
                stream_timestamp_ms=stream_ms,
                rf_score=rf_score,
                gate_reason=gate_reason or "Stage 1 xác nhận nghi ngờ té ngã.",
                snapshot_path=saved_name,
                extra_metadata=anchors_dict,
            )
            if inc is not None and not is_dup:
                self.set_stage1_status(Stage1Status.FALL_CONFIRMED)
                self._stage2_worker.enqueue(
                    Stage2Job(
                        incident_id=inc.incident_id,
                        frame_bgr=frame_bgr.copy(),
                        snapshot_path=saved_name,
                    )
                )

    @staticmethod
    def _draw_pose_overlay(frame_bgr: Any, res: Any) -> Any:
        """Draw YOLOv8n-Pose bounding box, 17 COCO keypoints, and status badge on MJPEG frame."""
        try:
            import cv2

            vis = frame_bgr.copy()
            h, w = vis.shape[:2]

            # Draw BED-01 ROI guide box
            cv2.rectangle(vis, (int(w * 0.08), int(h * 0.30)), (int(w * 0.45), int(h * 0.72)), (248, 189, 56), 2)
            cv2.putText(vis, "BED-01 ROI", (int(w * 0.08) + 6, int(h * 0.30) - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (253, 230, 186), 2)

            kps = getattr(res, "keypoints_norm", None) or []
            valid_pts: list[tuple[int, int, float]] = [
                (int(x * w), int(y * h), float(c)) for x, y, c in kps if c >= 0.30
            ]
            if valid_pts:
                color = (68, 68, 239) if getattr(res, "candidate", False) else (94, 197, 34)
                xs = [p[0] for p in valid_pts]
                ys = [p[1] for p in valid_pts]
                x1, y1 = max(0, min(xs) - 18), max(0, min(ys) - 18)
                x2, y2 = min(w - 1, max(xs) + 18), min(h - 1, max(ys) + 14)
                cv2.rectangle(vis, (x1, y1), (x2, y2), color, 2)
                label = "NGHI NGA" if getattr(res, "candidate", False) else "DANG GIAM SAT"
                cv2.rectangle(vis, (x1, max(0, y1 - 24)), (x1 + 150, max(24, y1)), color, -1)
                cv2.putText(vis, label, (x1 + 6, max(17, y1 - 7)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 2)

                edges = [
                    (5, 6), (5, 7), (7, 9), (6, 8), (8, 10),
                    (5, 11), (6, 12), (11, 12),
                    (11, 13), (13, 15), (12, 14), (14, 16),
                ]
                for a, b in edges:
                    if a < len(kps) and b < len(kps) and kps[a][2] >= 0.30 and kps[b][2] >= 0.30:
                        pa = (int(kps[a][0] * w), int(kps[a][1] * h))
                        pb = (int(kps[b][0] * w), int(kps[b][1] * h))
                        cv2.line(vis, pa, pb, color, 2)
                for px, py, _ in valid_pts:
                    cv2.circle(vis, (px, py), 4, color, -1)
            return vis
        except Exception:
            return frame_bgr

    def iter_mjpeg_frames(self) -> Generator[bytes, None, None]:
        """Sync generator for StreamingResponse MJPEG preview (never blocks asyncio event loop)."""
        try:
            import cv2
        except ImportError:
            return

        while not self._stop_event.is_set():
            if not self._capture_enabled.is_set():
                time.sleep(0.2)
                continue
            with self._frame_lock:
                src_frame = self._latest_annotated_frame if self._latest_annotated_frame is not None else self._latest_frame
                frame = src_frame.copy() if src_frame is not None else None
            if frame is None:
                time.sleep(0.1)
                continue
            ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
            if not ok:
                time.sleep(0.05)
                continue
            jpg_bytes = encoded.tobytes()
            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + jpg_bytes + b"\r\n"
            )
            time.sleep(0.04)
