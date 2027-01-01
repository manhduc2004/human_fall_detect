from __future__ import annotations

import base64
import time
from pathlib import Path

from app.ai.interfaces import Stage2Result
from app.ai.triage import classify_triage, format_surface_label_vi
from app.db.enums import IncidentPriority, Stage2Status

# Valid 1x1 dark slate PNG fallback (used only in AI_MODE=mock when no camera frame is available)
_MINIMAL_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


class MockStage2Provider:
    """Mock Stage 2 adapter — ONLY active when AI_MODE=mock."""

    def __init__(self) -> None:
        self.ready = True

    def load(self) -> bool:
        self.ready = True
        return True

    def infer_surface(
        self,
        *,
        surface_raw: str = "Tile",
        delay_seconds: float = 0.05,
        simulate_timeout: bool = False,
    ) -> Stage2Result:
        t0 = time.perf_counter()
        if delay_seconds > 0:
            time.sleep(delay_seconds)
        latency_ms = int((time.perf_counter() - t0) * 1000.0)
        if simulate_timeout:
            return Stage2Result(
                status=Stage2Status.TIMEOUT,
                surface_label=None,
                surface_confidence=None,
                priority_level=IncidentPriority.HIGH,
                latency_ms=latency_ms,
                error_message="Mock Stage 2 timeout",
            )
        priority, _ = classify_triage(surface_raw)
        return Stage2Result(
            status=Stage2Status.COMPLETED,
            surface_label=format_surface_label_vi(surface_raw),
            surface_confidence=None,
            priority_level=priority,
            latency_ms=latency_ms,
            raw_surface_output=surface_raw,
            strict_prediction=surface_raw,
        )


def write_mock_snapshot(snapshots_dir: Path, filename: str) -> str:
    snapshots_dir.mkdir(parents=True, exist_ok=True)
    target = snapshots_dir / filename
    target.write_bytes(_MINIMAL_PNG_BYTES)
    return filename
