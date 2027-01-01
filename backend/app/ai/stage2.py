from __future__ import annotations

import logging
import sys
import time
from pathlib import Path
from typing import Any

from app.ai.interfaces import Stage2Result
from app.ai.triage import classify_triage, format_surface_label_vi
from app.db.enums import IncidentPriority, Stage2Status

logger = logging.getLogger(__name__)

VQA_SURFACE_PROMPT = "<VQA>What surface is the fallen person lying on?"


class Stage2SurfaceClassifier:
    """Florence-2-base Full FT (FP16) loaded once on GPU, adapted from Stage3_Web_Demo/app.py."""

    def __init__(self, e2e_root: Path) -> None:
        self.e2e_root = e2e_root
        self.ready = False
        self._processor: Any = None
        self._model: Any = None
        self._semantic_label: Any = None
        self._strict_label: Any = None

    def load(self) -> bool:
        try:
            if not self.e2e_root.exists():
                logger.warning("Stage 2 artifact directory not found: %s", self.e2e_root)
                self.ready = False
                return False

            root_str = str(self.e2e_root)
            if root_str not in sys.path:
                sys.path.insert(0, root_str)

            import torch
            from transformers import AutoConfig, AutoModelForCausalLM, AutoProcessor
            from src.surface_labels import semantic_label, strict_label

            if not torch.cuda.is_available():
                logger.warning(
                    "CUDA GPU not available for Stage 2 Florence-2 FP16; "
                    "keeping server online with vlm_ready=False."
                )
                self.ready = False
                return False

            base = self.e2e_root / "models" / "florence2_base_pretrained"
            best = self.e2e_root / "models" / "florence2_fullft" / "best_model"
            if not base.exists() or not best.exists():
                logger.warning("Missing Stage 2 Florence-2 weights under %s", self.e2e_root)
                self.ready = False
                return False

            proc_dir = best.parent / "processor"
            proc_source = proc_dir if (proc_dir / "processor_config.json").is_file() else base

            self._processor = AutoProcessor.from_pretrained(
                str(proc_source),
                trust_remote_code=True,
                use_fast=True,
                local_files_only=True,
            )
            config = AutoConfig.from_pretrained(
                str(base),
                trust_remote_code=True,
                local_files_only=True,
            )
            if hasattr(config, "use_cache"):
                config.use_cache = True

            self._model = (
                AutoModelForCausalLM.from_pretrained(
                    str(best),
                    config=config,
                    trust_remote_code=True,
                    local_files_only=True,
                    torch_dtype=torch.float16,
                    attn_implementation="eager",
                    low_cpu_mem_usage=True,
                )
                .to("cuda:0")
                .eval()
            )
            self._semantic_label = semantic_label
            self._strict_label = strict_label
            self.ready = True
            logger.info("Stage 2 Florence-2-base Full FT loaded successfully on cuda:0 (FP16).")
            return True
        except Exception as exc:
            logger.warning("Stage 2 unavailable (%s); continuing with vlm_ready=False.", exc)
            self.ready = False
            return False

    def infer_surface(self, frame_bgr: Any) -> Stage2Result:
        if not self.ready or self._model is None or self._processor is None:
            return Stage2Result(
                status=Stage2Status.MODEL_UNAVAILABLE,
                surface_label=None,
                surface_confidence=None,
                priority_level=IncidentPriority.HIGH,
                error_message="Stage 2 VLM chưa sẵn sàng.",
            )

        t0 = time.perf_counter()
        try:
            import cv2
            from PIL import Image
            import torch

            rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
            image = Image.fromarray(rgb)
            encoded = self._processor(text=VQA_SURFACE_PROMPT, images=image, return_tensors="pt")
            inputs = {
                k: (v.to("cuda", dtype=torch.float16) if v.is_floating_point() else v.to("cuda"))
                for k, v in encoded.items()
            }
            with torch.inference_mode():
                ids = self._model.generate(
                    **inputs,
                    max_new_tokens=20,
                    num_beams=1,
                    do_sample=False,
                )
            raw = self._processor.batch_decode(ids, skip_special_tokens=True)[0].strip()
            surface = self._semantic_label(raw)
            strict = self._strict_label(raw)
            priority, _ = classify_triage(surface)
            latency_ms = int((time.perf_counter() - t0) * 1000.0)

            return Stage2Result(
                status=Stage2Status.COMPLETED,
                surface_label=format_surface_label_vi(surface),
                surface_confidence=None,  # Never fabricate confidence if model does not output one
                priority_level=priority,
                latency_ms=latency_ms,
                raw_surface_output=raw,
                strict_prediction=strict,
            )
        except Exception as exc:
            latency_ms = int((time.perf_counter() - t0) * 1000.0)
            logger.exception("Stage 2 inference error: %s", exc)
            return Stage2Result(
                status=Stage2Status.MODEL_UNAVAILABLE,
                surface_label=None,
                surface_confidence=None,
                priority_level=IncidentPriority.HIGH,
                latency_ms=latency_ms,
                error_message=str(exc),
            )
