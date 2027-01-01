from __future__ import annotations

import argparse
from pathlib import Path

from sqlalchemy import delete

from app.core.config import get_settings
from app.db.models import AiPipelineLog, DoctorOrder, Incident, IncidentAuditLog
from app.db.session import SessionLocal


def _clean_media_dir(directory: Path) -> int:
    if not directory.exists():
        return 0
    removed = 0
    for item in directory.iterdir():
        if item.is_file() and item.suffix.lower() in {".jpg", ".jpeg", ".png", ".mp4", ".webm"}:
            item.unlink(missing_ok=True)
            removed += 1
    return removed


def reset_runtime_demo_data() -> dict[str, int]:
    """Delete runtime incidents/orders/logs & snapshots while preserving users, room, bed, camera, patient."""
    settings = get_settings()
    with SessionLocal() as db:
        del_pipeline = db.execute(delete(AiPipelineLog)).rowcount or 0
        del_audits = db.execute(delete(IncidentAuditLog)).rowcount or 0
        del_orders = db.execute(delete(DoctorOrder)).rowcount or 0
        del_incidents = db.execute(delete(Incident)).rowcount or 0
        db.commit()

    del_snapshots = _clean_media_dir(settings.snapshots_dir)
    del_clips = _clean_media_dir(settings.storage_path / "clips")

    return {
        "ai_pipeline_logs": del_pipeline,
        "incident_audit_logs": del_audits,
        "doctor_orders": del_orders,
        "incidents": del_incidents,
        "snapshot_files": del_snapshots,
        "clip_files": del_clips,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Dọn sạch dữ liệu sự cố/log/snapshot demo (giữ nguyên users, room, bed, camera, patient)."
    )
    parser.add_argument(
        "-y",
        "--yes",
        action="store_true",
        help="Bỏ qua bước hỏi xác nhận và xóa ngay.",
    )
    args = parser.parse_args()

    if not args.yes:
        ans = input(
            "Xóa toàn bộ incidents, doctor_orders, incident_audit_logs, ai_pipeline_logs "
            "và ảnh trong storage/snapshots/? [y/N]: "
        ).strip().lower()
        if ans not in {"y", "yes"}:
            print("Đã hủy thao tác.")
            return

    stats = reset_runtime_demo_data()
    print("Đã dọn sạch dữ liệu demo thành công:")
    for key, count in stats.items():
        print(f"  - {key}: {count}")


if __name__ == "__main__":
    main()
