from __future__ import annotations

import logging
import queue
import threading
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from pathlib import Path
from typing import Callable

from sqlalchemy.orm import Session

from app.ai.interfaces import Stage2Job, Stage2Result
from app.ai.mock_provider import MockStage2Provider
from app.ai.stage2 import Stage2SurfaceClassifier
from app.db.enums import IncidentPriority, Stage2Status
from app.services import incident_service

logger = logging.getLogger(__name__)


class Stage2QueueWorker:
    """Bounded async queue (default maxsize=2) for Stage 2 Florence-2 surface classification."""

    def __init__(
        self,
        session_factory: Callable[[], Session],
        *,
        ai_mode: str = "mock",
        e2e_root: Path | None = None,
        maxsize: int = 2,
        timeout_seconds: float = 12.0,
    ) -> None:
        self._session_factory = session_factory
        self.ai_mode = ai_mode
        self.timeout_seconds = timeout_seconds
        self._queue: queue.Queue[Stage2Job] = queue.Queue(maxsize=maxsize)
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stage2-infer")

        if ai_mode == "live" and e2e_root is not None:
            self._live_model: Stage2SurfaceClassifier | None = Stage2SurfaceClassifier(e2e_root)
            self._mock_model: MockStage2Provider | None = None
        else:
            self._live_model = None
            self._mock_model = MockStage2Provider()

    @property
    def vlm_ready(self) -> bool:
        if self._live_model is not None:
            return self._live_model.ready
        return bool(self._mock_model and self._mock_model.ready)

    @property
    def queue_depth(self) -> int:
        return self._queue.qsize()

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run, name="stage2-queue-worker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3.0)
        self._executor.shutdown(wait=False)

    def enqueue(self, job: Stage2Job) -> bool:
        """Non-blocking enqueue. On queue.Full, keep HIGH priority and mark stage2_status=SKIPPED."""
        try:
            self._queue.put_nowait(job)
            return True
        except queue.Full:
            logger.warning("Stage 2 queue full; keeping HIGH alert for incident_id=%s", job.incident_id)
            with self._session_factory() as db:
                incident_service.update_from_stage2(
                    db,
                    incident_id=job.incident_id,
                    stage2_status=Stage2Status.SKIPPED,
                    surface_label=None,
                    surface_confidence=None,
                    priority_level=IncidentPriority.HIGH,
                    latency_ms=0,
                    event_code="STAGE2_QUEUE_FULL",
                    raw_payload={"reason": "queue.Full"},
                )
            return False

    def _infer_once(self, job: Stage2Job) -> Stage2Result:
        if self._live_model is not None:
            return self._live_model.infer_surface(job.frame_bgr)
        assert self._mock_model is not None
        return self._mock_model.infer_surface(
            surface_raw="Tile",
            delay_seconds=0.05,
            simulate_timeout=job.simulate_timeout,
        )

    def _run(self) -> None:
        if self._live_model is not None:
            self._live_model.load()
        elif self._mock_model is not None:
            self._mock_model.load()

        while not self._stop_event.is_set():
            try:
                job = self._queue.get(timeout=0.5)
            except queue.Empty:
                continue

            t0 = time.perf_counter()
            try:
                future = self._executor.submit(self._infer_once, job)
                res = future.result(timeout=self.timeout_seconds)
            except FuturesTimeoutError:
                latency_ms = int((time.perf_counter() - t0) * 1000.0)
                res = Stage2Result(
                    status=Stage2Status.TIMEOUT,
                    surface_label=None,
                    surface_confidence=None,
                    priority_level=IncidentPriority.HIGH,
                    latency_ms=latency_ms,
                    error_message=f"Stage 2 timeout after {self.timeout_seconds}s",
                )
            except Exception as exc:
                latency_ms = int((time.perf_counter() - t0) * 1000.0)
                res = Stage2Result(
                    status=Stage2Status.MODEL_UNAVAILABLE,
                    surface_label=None,
                    surface_confidence=None,
                    priority_level=IncidentPriority.HIGH,
                    latency_ms=latency_ms,
                    error_message=str(exc),
                )

            try:
                with self._session_factory() as db:
                    event_code = (
                        "STAGE2_COMPLETED"
                        if res.status == Stage2Status.COMPLETED
                        else "STAGE2_TIMEOUT"
                        if res.status == Stage2Status.TIMEOUT
                        else "STAGE2_MODEL_UNAVAILABLE"
                    )
                    incident_service.update_from_stage2(
                        db,
                        incident_id=job.incident_id,
                        stage2_status=res.status,
                        surface_label=res.surface_label,
                        surface_confidence=res.surface_confidence,
                        priority_level=res.priority_level,
                        latency_ms=res.latency_ms,
                        event_code=event_code,
                        raw_payload={
                            "raw_surface_output": res.raw_surface_output,
                            "strict_prediction": res.strict_prediction,
                            "error": res.error_message,
                        },
                    )
            except Exception as exc:
                logger.exception("Failed to persist Stage 2 update for %s: %s", job.incident_id, exc)
            finally:
                self._queue.task_done()
