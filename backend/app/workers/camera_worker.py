from __future__ import annotations

import logging
import os
import threading
import time
from collections.abc import Generator
from pathlib import Path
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
        self._source_changed = threading.Event()
        self._reset_stage1 = threading.Event()
        self._source_override: str | None = None
        self._source_label: str | None = None
        self._temp_video_path: Path | None = None
        self._video_paused: bool = False
        self._video_stop_reason: str | None = None  # "DETECTED" | "EOF" | None
        self._file_frame_ack = threading.Event()
        self._file_frame_ack.set()
        self._latest_frame_is_file: bool = False
        self._camera_roi_zone: list[float] | None = None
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

        # Ensure DB camera status matches actual capture state on fresh boot
        if not self._settings.CAMERA_AUTO_START:
            try:
                with self._session_factory() as db:
                    cam = camera_service.get_primary_camera(db)
                    if cam and cam.status != CameraStatus.OFFLINE:
                        camera_service.update_camera_status(
                            db,
                            cam,
                            CameraStatus.OFFLINE,
                            event_code="CAM_STOPPED_BY_USER",
                            message="Máy chủ khởi động lại — chờ người dùng cấp quyền bật camera.",
                            broadcast=False,
                        )
            except Exception as exc:
                logger.debug("Could not reset camera status on startup: %s", exc)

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
        self._cleanup_temp_video()
        self.running = False

    def _cleanup_temp_video(self) -> None:
        old = self._temp_video_path
        self._temp_video_path = None
        if old is not None:
            try:
                old.unlink(missing_ok=True)
            except Exception as exc:
                logger.debug("Could not delete temp uploaded video %s: %s", old, exc)

    @property
    def is_capture_enabled(self) -> bool:
        return self._capture_enabled.is_set()

    @property
    def current_source_type(self) -> str | None:
        if not self._capture_enabled.is_set():
            return None
        return "video" if self._source_override else "camera"

    @property
    def current_video_name(self) -> str | None:
        if not self._capture_enabled.is_set() or not self._source_override:
            return None
        return self._source_label

    @property
    def video_paused(self) -> bool:
        return self._video_paused

    @property
    def video_stop_reason(self) -> str | None:
        return self._video_stop_reason

    def _broadcast_video_status(self) -> None:
        ws_manager.broadcast_threadsafe(
            "camera.video_status",
            {
                "video_paused": self._video_paused,
                "reason": self._video_stop_reason,
                "video_name": self._source_label,
            },
        )

    def replay_video(self) -> bool:
        """Restart the currently loaded uploaded video from frame 0 and re-enable AI detection."""
        if not self._source_override or not Path(self._source_override).is_file():
            return False
        self._video_paused = False
        self._video_stop_reason = None
        self._file_frame_ack.set()
        self._start_ts = time.monotonic()
        with self._frame_lock:
            self._latest_frame = None
            self._latest_annotated_frame = None
            self._latest_frame_is_file = False
        self.set_stage1_status(Stage1Status.NORMAL)
        self._reset_stage1.set()
        self._source_changed.set()
        self._capture_enabled.set()
        self._broadcast_video_status()
        return True

    def enable_capture(
        self,
        *,
        source_override: str | None = None,
        source_label: str | None = None,
        temp_video_path: Path | None = None,
    ) -> None:
        """Start capturing from webcam/RTSP or an ephemeral user-uploaded video."""
        # Clean up any previously uploaded temp video that is being replaced
        if self._temp_video_path is not None and self._temp_video_path != temp_video_path:
            self._cleanup_temp_video()
        self._temp_video_path = temp_video_path
        self._video_paused = False
        self._video_stop_reason = None
        self._file_frame_ack.set()
        self._start_ts = time.monotonic()
        self._source_override = source_override
        self._source_label = source_label
        with self._frame_lock:
            self._latest_frame = None
            self._latest_annotated_frame = None
            self._latest_frame_is_file = False
        self.set_stage1_status(Stage1Status.NORMAL)
        self._reset_stage1.set()
        self._source_changed.set()
        self._capture_enabled.set()
        self._broadcast_video_status()
        if self._settings.AI_MODE != "live":
            with self._session_factory() as db:
                cam = camera_service.get_primary_camera(db)
                if cam:
                    msg = (
                        f"Đang nạp video kiểm thử {source_label} (AI_MODE=mock)."
                        if source_label
                        else "Người dùng đã cấp quyền bật camera (AI_MODE=mock)."
                    )
                    camera_service.update_camera_status(
                        db,
                        cam,
                        CameraStatus.ONLINE,
                        event_code="CAM_CONSENT_GRANTED",
                        message=msg,
                    )

    def disable_capture(self) -> None:
        """Stop capturing immediately, release camera/video handle, and delete temp upload."""
        self._capture_enabled.clear()
        self._source_override = None
        self._source_label = None
        self._video_paused = False
        self._video_stop_reason = None
        self._file_frame_ack.set()
        self._source_changed.set()
        with self._frame_lock:
            self._latest_frame = None
            self._latest_annotated_frame = None
            self._latest_frame_is_file = False
        self.set_stage1_status(Stage1Status.NORMAL)
        self._broadcast_video_status()
        with self._session_factory() as db:
            cam = camera_service.get_primary_camera(db)
            if cam:
                camera_service.update_camera_status(
                    db,
                    cam,
                    CameraStatus.OFFLINE,
                    event_code="CAM_STOPPED_BY_USER",
                    message="Người dùng đã tắt camera / dừng video kiểm thử.",
                )
        # Allow capture thread a moment to release cv2 handle before deleting temp file
        threading.Timer(0.6, self._cleanup_temp_video).start()

    def set_stage1_status(self, st: Stage1Status, *, broadcast: bool = True) -> None:
        if self.live_stage1_status == st:
            return
        self.live_stage1_status = st
        if broadcast:
            ws_manager.broadcast_threadsafe("stage1.status", {"stage1_status": st.value})

    def _resolve_stream_source(self, camera: Camera) -> str | int:
        if self._source_override:
            return self._source_override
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
            # Strictly wait until the user explicitly grants camera permission or picks a demo video
            if not self._capture_enabled.is_set() or self._video_paused:
                self._source_changed.clear()
                self._stop_event.wait(0.2)
                continue

            self._source_changed.clear()
            with self._session_factory() as db:
                cam = camera_service.get_primary_camera(db)
                if cam is None:
                    self._stop_event.wait(3.0)
                    continue
                cam_id = cam.camera_id
                source = self._resolve_stream_source(cam)
                label = self._source_label
                raw_roi = cam.roi_config.get("bed_zone") if isinstance(cam.roi_config, dict) else None
                parsed_roi: list[float] | None = None
                if isinstance(raw_roi, (list, tuple)) and len(raw_roi) == 4:
                    try:
                        vals = [float(v) for v in raw_roi]
                        if all(0.0 <= v <= 1.0 for v in vals) and vals[2] > vals[0] and vals[3] > vals[1]:
                            parsed_roi = vals
                    except (TypeError, ValueError):
                        parsed_roi = None

            is_file = isinstance(source, str) and not source.isdigit() and Path(source).is_file()
            # Never draw the room's static bed ROI rectangle on arbitrary uploaded demo videos
            self._camera_roi_zone = None if is_file else parsed_roi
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
                            message="Không thể mở nguồn camera / video demo.",
                        )
                self._stop_event.wait(2.0)
                if self._capture_enabled.is_set() and not is_file:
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

            fps_target = float(cap.get(cv2.CAP_PROP_FPS) or 25.0) if is_file else 0.0
            if is_file and (fps_target < 5.0 or fps_target > 60.0):
                fps_target = 25.0

            with self._session_factory() as db:
                c = db.get(Camera, cam_id)
                if c:
                    msg = f"Đang chạy video demo Stage 3: {label}" if is_file and label else "Camera đã kết nối luồng trực tiếp."
                    camera_service.update_camera_status(
                        db,
                        c,
                        CameraStatus.ONLINE,
                        event_code="CAM_RECONNECTED",
                        message=msg,
                    )

            try:
                file_frame_idx = 0
                while (
                    not self._stop_event.is_set()
                    and self._capture_enabled.is_set()
                    and not self._source_changed.is_set()
                    and not self._video_paused
                ):
                    t_frame_start = time.perf_counter()
                    ok, frame = cap.read()
                    if not ok:
                        if is_file:
                            # Wait briefly for Stage 1 to finish the last submitted frame before pausing at EOF
                            while (
                                not self._file_frame_ack.is_set()
                                and not self._stop_event.is_set()
                                and self._capture_enabled.is_set()
                                and not self._source_changed.is_set()
                                and not self._video_paused
                            ):
                                self._file_frame_ack.wait(0.05)
                            if not self._video_paused and not self._source_changed.is_set():
                                # Single-run demo video finished: pause and keep last frame until user clicks Replay
                                self._video_paused = True
                                self._video_stop_reason = "EOF"
                                self._broadcast_video_status()
                            break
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
                    if is_file:
                        file_frame_idx += 1
                        frame_ts = file_frame_idx / fps_target
                        self._file_frame_ack.clear()
                    else:
                        frame_ts = now

                    with self._frame_lock:
                        self._latest_frame = frame
                        self._latest_frame_ts = frame_ts
                        self._latest_frame_is_file = is_file
                        self._frame_seq += 1

                    if now - last_hb >= self._settings.CAMERA_HEARTBEAT_SECONDS:
                        last_hb = now
                        with self._session_factory() as db:
                            c = db.get(Camera, cam_id)
                            if c:
                                camera_service.heartbeat_camera(db, c)

                    if is_file:
                        # Synchronize demo video playback with Stage 1 so 0 frames are dropped
                        # and InactivityGate + RF velocity features match exact video timestamps.
                        while (
                            not self._file_frame_ack.is_set()
                            and not self._stop_event.is_set()
                            and self._capture_enabled.is_set()
                            and not self._source_changed.is_set()
                            and not self._video_paused
                        ):
                            self._file_frame_ack.wait(0.05)
                        elapsed = time.perf_counter() - t_frame_start
                        sleep_for = (1.0 / fps_target) - elapsed
                        if sleep_for > 0:
                            time.sleep(sleep_for)
            finally:
                self._file_frame_ack.set()
                cap.release()
                if not self._source_changed.is_set():
                    self._stop_event.wait(1.0)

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
        last_trigger_frame = -10**9
        # Pending snapshots: (due_frame, candidate_id, rf_score, gate_reason, anchors_dict)
        pending_snapshots: list[tuple[int, str, float | None, str, dict[str, Any]]] = []

        while not self._stop_event.is_set():
            if self._reset_stage1.is_set():
                self._reset_stage1.clear()
                detector.reset_state()
                pending_snapshots.clear()
                last_trigger_frame = -10**9
            if not self._capture_enabled.is_set() or self._video_paused:
                self._file_frame_ack.set()
                time.sleep(0.1)
                continue
            with self._frame_lock:
                if self._latest_frame is None or self._frame_seq == last_seq:
                    frame = None
                    ts = 0.0
                    is_file_frame = False
                else:
                    frame = self._latest_frame.copy()
                    ts = self._latest_frame_ts
                    is_file_frame = self._latest_frame_is_file
                    last_seq = self._frame_seq

            if frame is None:
                time.sleep(0.01)
                continue

            try:
                frame_count += 1
                res = detector.infer_frame(frame, ts)
                roi_to_draw = None if is_file_frame else self._camera_roi_zone
                annotated = self._draw_pose_overlay(frame, res, roi_bed_zone=roi_to_draw)
                with self._frame_lock:
                    self._latest_annotated_frame = annotated

                if res.status in (Stage1Status.TIMEOUT, Stage1Status.MODEL_UNAVAILABLE):
                    self.set_stage1_status(res.status)
                    continue

                if res.status == Stage1Status.VERIFYING:
                    self.set_stage1_status(Stage1Status.VERIFYING)
                elif res.status == Stage1Status.FALL_CONFIRMED and res.candidate:
                    if frame_count - last_trigger_frame >= 60:
                        last_trigger_frame = frame_count
                        cand_id = f"cand-{uuid4().hex[:8]}"
                        self.set_stage1_status(Stage1Status.FALL_CONFIRMED)
                        # RF_PLUS_GATE already waited min_frames of stillness, so commit immediately
                        self._commit_live_incident(
                            frame,
                            cand_id,
                            res.rf_score,
                            res.gate_reason,
                            res.anchors.to_dict(),
                        )
                        # For demo video mode, stop after 1 confirmed fall detection until user clicks Replay
                        if self._source_override:
                            self._video_paused = True
                            self._video_stop_reason = "DETECTED"
                            self._broadcast_video_status()
                else:
                    if not pending_snapshots:
                        self.set_stage1_status(Stage1Status.NORMAL)
            finally:
                if is_file_frame:
                    self._file_frame_ack.set()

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
    def _draw_pose_overlay(
        frame_bgr: Any,
        res: Any,
        *,
        roi_bed_zone: list[float] | None = None,
    ) -> Any:
        """Draw YOLOv8n-Pose person bounding box, COCO keypoints, and optional room ROI."""
        try:
            import cv2

            vis = frame_bgr.copy()
            h, w = vis.shape[:2]

            # Draw configured BED-01 ROI only for live room camera (never hardcoded on demo videos)
            if roi_bed_zone and len(roi_bed_zone) == 4:
                rx1 = int(roi_bed_zone[0] * w)
                ry1 = int(roi_bed_zone[1] * h)
                rx2 = int(roi_bed_zone[2] * w)
                ry2 = int(roi_bed_zone[3] * h)
                cv2.rectangle(vis, (rx1, ry1), (rx2, ry2), (248, 189, 56), 2)
                cv2.putText(
                    vis,
                    "BED-01 ROI",
                    (rx1 + 6, max(18, ry1 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    (253, 230, 186),
                    2,
                )

            kps = getattr(res, "keypoints_norm", None) or []
            bbox_norm = getattr(res, "bbox_norm", None)
            valid_pts: list[tuple[int, int, float]] = [
                (int(x * w), int(y * h), float(c)) for x, y, c in kps if c >= 0.30
            ]
            has_bbox = isinstance(bbox_norm, (list, tuple)) and len(bbox_norm) == 4
            if has_bbox or valid_pts:
                st = getattr(res, "status", Stage1Status.NORMAL)
                if st == Stage1Status.FALL_CONFIRMED:
                    color = (68, 68, 239)   # Red
                    label = "XAC NHAN NGA (RF+GATE)"
                    badge_w = 225
                elif st in (Stage1Status.VERIFYING, Stage1Status.RF_CANDIDATE):
                    color = (11, 158, 245)  # Amber
                    label = "DANG XAC MINH (GATE)"
                    badge_w = 210
                else:
                    color = (94, 197, 34)   # Green
                    label = "DANG GIAM SAT"
                    badge_w = 150

                if has_bbox:
                    x1 = max(0, int(bbox_norm[0] * w))
                    y1 = max(0, int(bbox_norm[1] * h))
                    x2 = min(w - 1, int(bbox_norm[2] * w))
                    y2 = min(h - 1, int(bbox_norm[3] * h))
                else:
                    xs = [p[0] for p in valid_pts]
                    ys = [p[1] for p in valid_pts]
                    x1, y1 = max(0, min(xs) - 18), max(0, min(ys) - 18)
                    x2, y2 = min(w - 1, max(xs) + 18), min(h - 1, max(ys) + 14)

                cv2.rectangle(vis, (x1, y1), (x2, y2), color, 2)
                badge_y1 = max(0, y1 - 24)
                badge_y2 = badge_y1 + 24
                cv2.rectangle(vis, (x1, badge_y1), (min(w - 1, x1 + badge_w), badge_y2), color, -1)
                cv2.putText(vis, label, (x1 + 6, badge_y2 - 7), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 2)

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
            time.sleep(0.15 if self._video_paused else 0.04)
