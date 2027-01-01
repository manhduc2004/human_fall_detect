"""AAL Telecare Stage 3 Backend: FastAPI + WebSocket + 3 Threads + Bounded Queue.

Hỗ trợ hai chế độ:
  1) Chế độ Mock (mặc định khi chạy uvicorn): kiểm thử WebSocket /ws/telecare,
     hàng đợi maxsize=2, Triage Đỏ/Vàng và nút xác nhận điều dưỡng không cần GPU/webcam.
  2) Chế độ Pipeline thật (--mode pipeline): kết nối trực tiếp webcam/video với
     YOLOv8n-Pose + KinematicTrigger (Stage 1) và Florence-2-base Full FT (Stage 2)
     từ gói fall_e2e_fullft (nạp mô hình 1 lần duy nhất khi khởi động).
"""

from __future__ import annotations

import argparse
import asyncio
from collections import deque
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import datetime
import math
import os
from pathlib import Path
import queue
import random
import sys
import threading
import time
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent
TEMPLATES_DIR = ROOT / "templates"
STATIC_DIR = ROOT / "static"

COCO_EDGES = [
    [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
    [5, 11], [6, 12], [11, 12],
    [11, 13], [13, 15], [12, 14], [14, 16],
    [0, 1], [0, 2], [1, 3], [2, 4],
]

HARD_SURFACES = {"Tile", "Wood", "Stair", "Concrete"}
SOFT_SURFACES = {"Bed", "Carpet_Mat", "Grass"}


class AckBody(BaseModel):
    decision: str
    reviewer: str = "Điều dưỡng Trực"
    note: str = ""


def classify_triage(surface: str) -> dict[str, str]:
    """Quy tắc phân tầng Đỏ/Vàng (quy ước kỹ thuật, chưa thay thế chẩn đoán bác sĩ)."""
    if surface in HARD_SURFACES:
        return {
            "level": "RED",
            "reason": f"Hard surface ({surface}): high impact risk",
        }
    if surface in SOFT_SURFACES:
        return {
            "level": "YELLOW",
            "reason": f"Soft surface ({surface}): lower impact risk, check on patient",
        }
    return {
        "level": "RED",
        "reason": "Unrecognized or ambiguous surface: escalated to RED for safety",
    }


def compute_kinematic_anchors(pose, min_conf: float = 0.30) -> dict[str, Any]:
    """Trích xuất góc cột sống, hướng nghiêng và độ gần đầu-sàn từ 17 khớp COCO."""
    import numpy as np

    if pose is None:
        return {"theta_spine_deg": None, "d_head": None, "lateral": "không rõ"}
    p = np.asarray(pose, dtype=float)

    def ok(idx: int) -> bool:
        return bool(np.isfinite(p[idx, :3]).all() and p[idx, 2] >= min_conf)

    theta = None
    d_head = None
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
    return {"theta_spine_deg": theta, "d_head": d_head, "lateral": lateral}


def build_clinical_summary(
    surface: str,
    triage_level: str,
    rf_prob: float,
    anchors: dict[str, Any],
) -> str:
    prefix = "BÁO ĐỘNG ĐỎ" if triage_level == "RED" else "CẢNH BÁO VÀNG"
    theta = anchors.get("theta_spine_deg")
    d_head = anchors.get("d_head")
    lateral = anchors.get("lateral", "không rõ")
    geom_part = (
        f"Góc nghiêng cột sống {theta}° (hướng {lateral}), hệ số đầu–sàn d_head={d_head}."
        if theta is not None
        else "Khớp thân trên bị che khuất một phần tại thời điểm chụp."
    )
    return (
        f"{prefix}: Phát hiện ứng viên té ngã (RF={rf_prob:.2f}). "
        f"{geom_part} Stage 2 (Florence-2 Full FT) nhận diện bề mặt tiếp xúc: {surface}. "
        f"Kết quả AI chỉ mang tính hỗ trợ, đề nghị điều dưỡng kiểm tra xác nhận trực tiếp."
    )


@dataclass
class TelecareRuntime:
    mode: str = os.getenv("AAL_MODE", "mock")
    source: str = os.getenv("AAL_SOURCE", "0")
    e2e_root: Path = Path(os.getenv("AAL_E2E_ROOT", str(ROOT.parent / "fall_e2e_fullft")))
    session_id: str = field(default_factory=lambda: uuid4().hex[:6])

    loop: asyncio.AbstractEventLoop | None = None
    clients: set[WebSocket] = field(default_factory=set)
    stop_event: threading.Event = field(default_factory=threading.Event)
    stage2_queue: queue.Queue = field(default_factory=lambda: queue.Queue(maxsize=2))

    # Latest-frame-only slot cho camera thread -> Stage 1 thread
    frame_lock: threading.Lock = field(default_factory=threading.Lock)
    latest_frame: Any = None
    latest_frame_ts: float = 0.0
    frame_seq: int = 0
    dropped_frames: int = 0

    # Incidents store
    incidents_lock: threading.Lock = field(default_factory=threading.Lock)
    incidents: deque = field(default_factory=lambda: deque(maxlen=100))
    incident_counter: int = 0

    # Telemetry
    cam_fps: float = 0.0
    pose_fps: float = 0.0
    vlm_ready: bool = False

    def next_incident_id(self) -> str:
        with self.incidents_lock:
            self.incident_counter += 1
            return f"{self.session_id}-{self.incident_counter:04d}"

    def add_incident(self, payload: dict[str, Any]) -> None:
        with self.incidents_lock:
            self.incidents.appendleft(payload)

    def ack_incident(self, incident_id: str, decision: str, reviewer: str, note: str) -> dict[str, Any] | None:
        if decision not in {"CONFIRMED_FALL", "FALSE_ALARM"}:
            raise ValueError("decision phải là CONFIRMED_FALL hoặc FALSE_ALARM")
        with self.incidents_lock:
            for item in self.incidents:
                if item["incident_id"] == incident_id:
                    item["status"] = decision
                    item["ack"] = {
                        "reviewer": reviewer,
                        "note": note,
                        "reviewed_at": datetime.now().isoformat(timespec="seconds"),
                    }
                    return {
                        "type": "incident_update",
                        "incident_id": incident_id,
                        "status": decision,
                        "ack": item["ack"],
                    }
        return None

    async def _broadcast_coro(self, message: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self.clients):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)

    def broadcast_threadsafe(self, message: dict[str, Any]) -> None:
        if self.loop is None or self.loop.is_closed() or not self.clients:
            return
        self.loop.call_soon_threadsafe(
            lambda: asyncio.create_task(self._broadcast_coro(message))
        )


runtime = TelecareRuntime()


def _mock_pose_sequence(tick: int, fall_phase: float | None) -> tuple[list[list[float]], float, str, dict[str, Any]]:
    t = tick / 30.0
    if fall_phase is None:
        cx = 0.5 + math.sin(t * 1.1) * 0.16
        tilt = math.sin(t * 2.2) * 0.07
        rf = 0.06 + abs(math.sin(t * 2.0)) * 0.05
        posture = "Đứng / Đi lại bình thường (ADL)"
        cy = 0.57
    else:
        cx = 0.52
        tilt = 0.08 + fall_phase * 1.32
        cy = 0.57 + fall_phase * 0.23
        rf = 0.20 + fall_phase * 0.54
        posture = "Đang sụp ngã..." if fall_phase < 1.0 else "Nằm bất động trên bề mặt"

    torso, leg = 0.20, 0.25
    sin_t, cos_t = math.sin(tilt), math.cos(tilt)
    sx, sy = cx + sin_t * torso, cy - cos_t * torso
    nx, ny = sx + sin_t * 0.065, sy - cos_t * 0.065
    sw, hw = 0.048 * cos_t + 0.015, 0.036 * cos_t + 0.012
    swing = math.sin(t * 4.5) * 0.035 * (1.0 - abs(sin_t)) if fall_phase is None else 0.0

    kp = [
        [nx, ny, 0.96],
        [nx - 0.01, ny - 0.008, 0.92],
        [nx + 0.01, ny - 0.008, 0.92],
        [nx - 0.018, ny, 0.85],
        [nx + 0.018, ny, 0.85],
        [sx - sw, sy, 0.96],
        [sx + sw, sy, 0.96],
        [sx - sw - 0.025 + sin_t * 0.04, sy + 0.08 * cos_t + 0.02, 0.92],
        [sx + sw + 0.025 + sin_t * 0.04, sy + 0.08 * cos_t + 0.02, 0.92],
        [sx - sw - 0.04 + sin_t * 0.04, sy + 0.15 * cos_t + 0.04, 0.88],
        [sx + sw + 0.04 + sin_t * 0.04, sy + 0.15 * cos_t + 0.04, 0.88],
        [cx - hw, cy, 0.97],
        [cx + hw, cy, 0.97],
        [cx - hw - sin_t * leg * 0.46 + swing, cy + cos_t * leg * 0.48, 0.93],
        [cx + hw - sin_t * leg * 0.46 - swing, cy + cos_t * leg * 0.48, 0.93],
        [cx - hw - sin_t * leg * 0.92 + swing * 1.3, min(0.85, cy + cos_t * leg * 0.95), 0.90],
        [cx + hw - sin_t * leg * 0.92 - swing * 1.3, min(0.85, cy + cos_t * leg * 0.95), 0.90],
    ]
    theta = round(abs(math.degrees(tilt)), 1)
    d_head = round(max(0.10, 1.85 - (fall_phase or 0.0) * 1.70), 2)
    return kp, round(rf, 4), posture, {"theta_spine_deg": theta, "d_head": d_head, "lateral": "phải"}


def mock_stage2_worker(rt: TelecareRuntime) -> None:
    rt.vlm_ready = True
    while not rt.stop_event.is_set():
        try:
            job = rt.stage2_queue.get(timeout=0.5)
        except queue.Empty:
            continue
        t0 = time.perf_counter()
        time.sleep(0.09)  # Giả lập độ trễ Florence-2 FP16 (~90 ms)
        surface = random.choice(["Tile", "Bed", "Wood", "Stair", "Carpet_Mat"])
        triage = classify_triage(surface)
        latency_ms = (time.perf_counter() - t0) * 1000.0
        payload = {
            "type": "incident",
            "incident_id": job["incident_id"],
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "rf_probability": job["rf_probability"],
            "surface": {"label": surface, "raw_surface_output": surface},
            "triage": triage,
            "latency_ms": round(latency_ms, 1),
            "kinematics": job["anchors"],
            "report": {
                "summary": build_clinical_summary(surface, triage["level"], job["rf_probability"], job["anchors"])
            },
            "status": "PENDING_REVIEW",
        }
        rt.add_incident(payload)
        rt.broadcast_threadsafe(payload)
        rt.stage2_queue.task_done()


def mock_stage1_worker(rt: TelecareRuntime) -> None:
    tick = 0
    fall_counter = None
    last_status_ts = time.perf_counter()
    while not rt.stop_event.is_set():
        loop_t0 = time.perf_counter()
        tick += 1
        # Cứ mỗi ~18 giây (540 frame) giả lập một cú ngã ngắn 3 giây
        if tick % 540 == 300:
            fall_counter = 0

        fall_phase = None
        if fall_counter is not None:
            fall_phase = min(1.0, fall_counter / 24.0)
            fall_counter += 1
            if fall_counter == 20:
                cid = rt.next_incident_id()
                rf_val = 0.74
                rt.broadcast_threadsafe({"type": "candidate", "candidate_id": cid, "rf_score": rf_val})
                job = {
                    "incident_id": cid,
                    "rf_probability": rf_val,
                    "anchors": {"theta_spine_deg": 78.5, "d_head": 0.14, "lateral": "phải"},
                }
                try:
                    rt.stage2_queue.put_nowait(job)
                except queue.Full:
                    # Hàng đợi đầy vẫn phải phát báo động Đỏ an toàn
                    fallback = {
                        "type": "incident",
                        "incident_id": cid,
                        "rf_probability": rf_val,
                        "surface": {"label": "UNRECOGNIZED"},
                        "triage": classify_triage("UNRECOGNIZED"),
                        "latency_ms": 0.0,
                        "kinematics": job["anchors"],
                        "report": {"summary": "BÁO ĐỘNG ĐỎ: Hàng đợi Stage 2 đang bận, phát cảnh báo an toàn ngay lập tức."},
                        "status": "PENDING_REVIEW",
                    }
                    rt.add_incident(fallback)
                    rt.broadcast_threadsafe(fallback)
            if fall_counter > 105:
                fall_counter = None

        kp, rf_score, posture, anchors = _mock_pose_sequence(tick, fall_phase)
        rt.broadcast_threadsafe({
            "type": "pose",
            "kp": kp,
            "rf_score": rf_score,
            "posture_text": posture,
            "anchors": anchors,
        })

        now = time.perf_counter()
        if now - last_status_ts >= 1.0:
            rt.cam_fps = 30.0
            rt.pose_fps = 29.8
            rt.broadcast_threadsafe({
                "type": "status",
                "cam_fps": rt.cam_fps,
                "pose_fps": rt.pose_fps,
                "queue_depth": rt.stage2_queue.qsize(),
                "queue_max": 2,
                "vlm_ready": rt.vlm_ready,
            })
            last_status_ts = now

        elapsed = time.perf_counter() - loop_t0
        time.sleep(max(0.001, (1.0 / 30.0) - elapsed))


def pipeline_camera_thread(rt: TelecareRuntime) -> None:
    import cv2

    src: int | str = int(rt.source) if rt.source.isdigit() else rt.source
    cap = cv2.VideoCapture(src)
    if not cap.isOpened():
        raise RuntimeError(f"Không mở được nguồn camera/video: {rt.source}")
    fps_target = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    if fps_target <= 1 or fps_target > 120:
        fps_target = 30.0
    is_file = not isinstance(src, int)
    t_prev = time.perf_counter()
    count = 0

    try:
        while not rt.stop_event.is_set():
            ok, frame = cap.read()
            if not ok:
                if is_file:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                break
            now = time.perf_counter()
            with rt.frame_lock:
                if rt.latest_frame is not None:
                    rt.dropped_frames += 1
                rt.latest_frame = frame
                rt.latest_frame_ts = now
                rt.frame_seq += 1
            count += 1
            if now - t_prev >= 1.0:
                rt.cam_fps = count / (now - t_prev)
                count = 0
                t_prev = now
            if is_file:
                time.sleep(1.0 / fps_target)
    finally:
        cap.release()


def pipeline_stage1_thread(rt: TelecareRuntime) -> None:
    sys.path.insert(0, str(rt.e2e_root))
    import torch
    from ultralytics import YOLO
    from src.kinematic_trigger import (
        KinematicTrigger,
        MIN_KEYPOINT_CONFIDENCE,
        extract_kinematic_features,
    )
    from src.test_urfd import select_person

    device = "0" if torch.cuda.is_available() else "cpu"
    pose_model = YOLO(str(rt.e2e_root / "yolov8n-pose.pt"))
    trigger = KinematicTrigger(rt.e2e_root / "models" / "model_rf_full.pkl")

    hip_history: list[tuple[float, float, float]] = []
    last_seq = -1
    frame_count = 0
    rf_was_high = False
    last_trigger_frame = -10**9
    pending_snapshots: list[tuple[int, str, float, dict[str, Any]]] = []
    last_prob = 0.0
    pose_counter = 0
    t_prev = time.perf_counter()

    while not rt.stop_event.is_set():
        with rt.frame_lock:
            if rt.latest_frame is None or rt.frame_seq == last_seq:
                frame = None
            else:
                frame = rt.latest_frame.copy()
                ts = rt.latest_frame_ts
                last_seq = rt.frame_seq
        if frame is None:
            time.sleep(0.005)
            continue

        frame_count += 1
        h, w = frame.shape[:2]
        prediction = pose_model.predict(source=frame, conf=0.10, verbose=False, device=device)[0]
        bbox, pose = select_person(prediction)
        if pose is None or bbox is None:
            features = {name: float("nan") for name in ("AR", "v_y", "theta_spine_deg", "d_head", "KAI")}
            pose_present = False
            kp_norm = [[0.0, 0.0, 0.0] for _ in range(17)]
            anchors = {"theta_spine_deg": None, "d_head": None, "lateral": "không rõ"}
        else:
            features, hip_history, pose_present = extract_kinematic_features(
                bbox=bbox, keypoints=pose, timestamp=ts, hip_history=hip_history,
                min_confidence=MIN_KEYPOINT_CONFIDENCE,
            )
            kp_norm = [
                [round(float(x / w), 4), round(float(y / h), 4), round(float(c), 3)]
                for x, y, c in pose
            ]
            anchors = compute_kinematic_anchors(pose, min_conf=MIN_KEYPOINT_CONFIDENCE)

        event = trigger.update(features, pose_present)
        if event is not None:
            last_prob = float(event["probability"])
            rf_high = bool(event["candidate"])
            if rf_high and not rf_was_high and (frame_count - last_trigger_frame >= 60):
                last_trigger_frame = frame_count
                cid = rt.next_incident_id()
                pending_snapshots.append((frame_count + 10, cid, last_prob, anchors))
                rt.broadcast_threadsafe({"type": "candidate", "candidate_id": cid, "rf_score": round(last_prob, 4)})
            rf_was_high = rf_high

        for due_frame, cid, trig_prob, trig_anchors in list(pending_snapshots):
            if frame_count >= due_frame:
                pending_snapshots.remove((due_frame, cid, trig_prob, trig_anchors))
                job = {
                    "incident_id": cid,
                    "rf_probability": round(trig_prob, 4),
                    "anchors": trig_anchors,
                    "frame_bgr": frame.copy(),
                }
                try:
                    rt.stage2_queue.put_nowait(job)
                except queue.Full:
                    fallback = {
                        "type": "incident",
                        "incident_id": cid,
                        "rf_probability": job["rf_probability"],
                        "surface": {"label": "UNRECOGNIZED"},
                        "triage": classify_triage("UNRECOGNIZED"),
                        "latency_ms": 0.0,
                        "kinematics": trig_anchors,
                        "report": {"summary": "BÁO ĐỘNG ĐỎ: Hàng đợi VLM đang đầy, phát cảnh báo an toàn ngay."},
                        "status": "PENDING_REVIEW",
                    }
                    rt.add_incident(fallback)
                    rt.broadcast_threadsafe(fallback)

        rt.broadcast_threadsafe({
            "type": "pose",
            "kp": kp_norm,
            "rf_score": round(last_prob, 4),
            "posture_text": "Nghi ngã" if last_prob >= trigger.threshold else ("Đang theo dõi" if pose_present else "Không thấy người"),
            "anchors": anchors,
        })

        pose_counter += 1
        now = time.perf_counter()
        if now - t_prev >= 1.0:
            rt.pose_fps = pose_counter / (now - t_prev)
            pose_counter = 0
            t_prev = now
            rt.broadcast_threadsafe({
                "type": "status",
                "cam_fps": round(rt.cam_fps, 1),
                "pose_fps": round(rt.pose_fps, 1),
                "queue_depth": rt.stage2_queue.qsize(),
                "queue_max": 2,
                "vlm_ready": rt.vlm_ready,
            })


def pipeline_stage2_thread(rt: TelecareRuntime) -> None:
    sys.path.insert(0, str(rt.e2e_root))
    import cv2
    from PIL import Image
    import torch
    from transformers import AutoConfig, AutoModelForCausalLM, AutoProcessor
    from src.surface_labels import semantic_label, strict_label

    if not torch.cuda.is_available():
        raise RuntimeError("Stage 2 cần CUDA GPU để nạp Florence-2-base FP16.")

    base = rt.e2e_root / "models" / "florence2_base_pretrained"
    best = rt.e2e_root / "models" / "florence2_fullft" / "best_model"
    proc_dir = best.parent / "processor"
    proc_source = proc_dir if (proc_dir / "processor_config.json").is_file() else base

    processor = AutoProcessor.from_pretrained(str(proc_source), trust_remote_code=True, use_fast=True, local_files_only=True)
    config = AutoConfig.from_pretrained(str(base), trust_remote_code=True, local_files_only=True)
    if hasattr(config, "use_cache"):
        config.use_cache = True
    model = AutoModelForCausalLM.from_pretrained(
        str(best), config=config, trust_remote_code=True, local_files_only=True,
        torch_dtype=torch.float16, attn_implementation="eager", low_cpu_mem_usage=True,
    ).to("cuda:0").eval()
    rt.vlm_ready = True
    question = "<VQA>What surface is the fallen person lying on?"

    while not rt.stop_event.is_set():
        try:
            job = rt.stage2_queue.get(timeout=0.5)
        except queue.Empty:
            continue
        t0 = time.perf_counter()
        rgb = cv2.cvtColor(job["frame_bgr"], cv2.COLOR_BGR2RGB)
        image = Image.fromarray(rgb)
        encoded = processor(text=question, images=image, return_tensors="pt")
        inputs = {
            k: (v.to("cuda", dtype=torch.float16) if v.is_floating_point() else v.to("cuda"))
            for k, v in encoded.items()
        }
        with torch.inference_mode():
            ids = model.generate(**inputs, max_new_tokens=20, num_beams=1, do_sample=False)
        raw = processor.batch_decode(ids, skip_special_tokens=True)[0].strip()
        surface = semantic_label(raw)
        triage = classify_triage(surface)
        latency_ms = (time.perf_counter() - t0) * 1000.0

        payload = {
            "type": "incident",
            "incident_id": job["incident_id"],
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "rf_probability": job["rf_probability"],
            "surface": {"label": surface, "raw_surface_output": raw, "strict_prediction": strict_label(raw)},
            "triage": triage,
            "latency_ms": round(latency_ms, 1),
            "kinematics": job["anchors"],
            "report": {
                "summary": build_clinical_summary(surface, triage["level"], job["rf_probability"], job["anchors"])
            },
            "status": "PENDING_REVIEW",
        }
        rt.add_incident(payload)
        rt.broadcast_threadsafe(payload)
        rt.stage2_queue.task_done()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    runtime.loop = asyncio.get_running_loop()
    runtime.stop_event.clear()
    threads: list[threading.Thread] = []
    if runtime.mode == "pipeline":
        threads = [
            threading.Thread(target=pipeline_stage2_thread, args=(runtime,), daemon=True),
            threading.Thread(target=pipeline_camera_thread, args=(runtime,), daemon=True),
            threading.Thread(target=pipeline_stage1_thread, args=(runtime,), daemon=True),
        ]
    else:
        threads = [
            threading.Thread(target=mock_stage2_worker, args=(runtime,), daemon=True),
            threading.Thread(target=mock_stage1_worker, args=(runtime,), daemon=True),
        ]
    for t in threads:
        t.start()
    try:
        yield
    finally:
        runtime.stop_event.set()


app = FastAPI(title="AAL Telecare Stage 3", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def index():
    return FileResponse(TEMPLATES_DIR / "index.html")


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "mode": runtime.mode,
        "vlm_ready": runtime.vlm_ready,
        "queue_depth": runtime.stage2_queue.qsize(),
        "cam_fps": round(runtime.cam_fps, 1),
        "pose_fps": round(runtime.pose_fps, 1),
        "dropped_frames": runtime.dropped_frames,
    }


@app.get("/api/incidents")
async def list_incidents():
    with runtime.incidents_lock:
        return {"incidents": list(runtime.incidents)}


@app.post("/api/incidents/{incident_id}/ack")
async def ack_incident_http(incident_id: str, body: AckBody):
    try:
        updated = runtime.ack_incident(incident_id, body.decision, body.reviewer, body.note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    await runtime._broadcast_coro(updated)
    return updated


@app.websocket("/ws/telecare")
async def telecare_ws(ws: WebSocket):
    await ws.accept()
    runtime.clients.add(ws)
    try:
        await ws.send_json({
            "type": "hello",
            "session_id": runtime.session_id,
            "mode": runtime.mode,
            "edges": COCO_EDGES,
        })
        while True:
            data = await ws.receive_json()
            if data.get("type") == "ack":
                updated = runtime.ack_incident(
                    data.get("incident_id", ""),
                    data.get("decision", ""),
                    data.get("reviewer", "Điều dưỡng Trực"),
                    data.get("note", ""),
                )
                if updated is not None:
                    await runtime._broadcast_coro(updated)
    except WebSocketDisconnect:
        runtime.clients.discard(ws)


if __name__ == "__main__":
    import uvicorn

    parser = argparse.ArgumentParser(description="Run AAL Telecare Stage 3 server")
    parser.add_argument("--mode", choices=["mock", "pipeline"], default="mock")
    parser.add_argument("--source", default="0", help="Webcam index (0) hoặc đường dẫn file video")
    parser.add_argument("--e2e-root", default=str(ROOT.parent / "fall_e2e_fullft"))
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    runtime.mode = args.mode
    runtime.source = args.source
    runtime.e2e_root = Path(args.e2e_root).resolve()
    uvicorn.run(app, host=args.host, port=args.port)
