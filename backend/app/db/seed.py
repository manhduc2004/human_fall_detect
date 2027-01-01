from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.enums import BedStatus, CameraProtocol, CameraStatus, FallRiskLevel, UserRole
from app.db.models import (
    Bed,
    Camera,
    CareAssignment,
    Patient,
    PatientBedAssignment,
    Room,
    User,
)
from app.db.session import SessionLocal


def seed_demo_data(db: Session, default_password: str | None = None) -> dict[str, str]:
    """Idempotent seed for AAL Telecare Stage 3 MVP (1 room, 1 bed, 1 patient, 1 camera, 3 users)."""
    pwd = default_password or get_settings().SEED_DEFAULT_PASSWORD
    now = datetime.now(timezone.utc)

    # 1. Users
    def upsert_user(
        username: str,
        full_name: str,
        role: UserRole,
        department: str,
        specialty: str | None,
        internal_ext: str,
        phone: str,
        shift_code: str,
        is_active: bool,
    ) -> User:
        existing = db.scalar(select(User).where(User.username == username))
        if existing:
            return existing
        user = User(
            username=username,
            password_hash=hash_password(pwd),
            full_name=full_name,
            role=role,
            department=department,
            specialty=specialty,
            internal_ext=internal_ext,
            phone=phone,
            shift_code=shift_code,
            is_active=is_active,
        )
        db.add(user)
        db.flush()
        return user

    nurse_thao = upsert_user(
        username="dd.thao",
        full_name="ĐD. Nguyễn Thị Thảo",
        role=UserRole.NURSE,
        department="Khoa Lão khoa",
        specialty=None,
        internal_ext="101",
        phone="0902 101 101",
        shift_code="CA-SANG",
        is_active=True,
    )
    doc_minh = upsert_user(
        username="bs.minh",
        full_name="BS. Trần Quang Minh",
        role=UserRole.DOCTOR,
        department="Khoa Lão khoa",
        specialty="Lão khoa & Nội tổng quát",
        internal_ext="104",
        phone="0902 104 104",
        shift_code="CA-SANG",
        is_active=True,
    )
    upsert_user(
        username="dd.khoa",
        full_name="ĐD. Tài khoản tạm khóa",
        role=UserRole.NURSE,
        department="Khoa Lão khoa",
        specialty=None,
        internal_ext="109",
        phone="0902 109 109",
        shift_code="CA-TOI",
        is_active=False,
    )

    # 2. Room
    room = db.scalar(select(Room).where(Room.room_code == "ROOM-01"))
    if room is None:
        room = Room(
            room_code="ROOM-01",
            room_name="Phòng 01",
            building="Tòa A",
            floor="Tầng 3",
            department="Khoa Lão khoa",
        )
        db.add(room)
        db.flush()

    # 3. Bed
    bed = db.scalar(select(Bed).where(Bed.room_id == room.room_id, Bed.bed_code == "BED-01"))
    if bed is None:
        bed = Bed(
            room_id=room.room_id,
            bed_code="BED-01",
            bed_label="Giường 01",
            status=BedStatus.OCCUPIED,
        )
        db.add(bed)
        db.flush()

    # 4. Camera
    camera = db.scalar(select(Camera).where(Camera.camera_code == "CAM-P01-G01"))
    if camera is None:
        camera = Camera(
            camera_code="CAM-P01-G01",
            room_id=room.room_id,
            bed_id=bed.bed_id,
            stream_protocol=CameraProtocol.RTSP,
            stream_url_ref="CAM_P01_G01_STREAM_URL",
            resolution="1280x720",
            target_fps=25,
            roi_config={"bed_zone": [0.1, 0.3, 0.45, 0.7]},
            status=CameraStatus.ONLINE,
            last_heartbeat_at=now,
            is_active=True,
        )
        db.add(camera)
        db.flush()

    # 5. Patient (PT-001, 78 years old, is_demo_data=True)
    patient = db.scalar(select(Patient).where(Patient.patient_code == "PT-001"))
    if patient is None:
        patient = Patient(
            patient_code="PT-001",
            full_name="Nguyễn Minh An",
            dob=date(1948, 5, 12),
            gender="Nam",
            fall_risk_level=FallRiskLevel.HIGH,
            primary_doctor_id=doc_minh.user_id,
            emergency_contact_name="Nguyễn Minh Tuấn (con trai)",
            emergency_contact_phone="0901 234 567",
            medical_summary=(
                "Tăng huyết áp độ II đang điều trị ổn định; tiền sử choáng tư thế khi ngồi dậy "
                "đột ngột; hạn chế tự đi lại một mình vào ban đêm."
            ),
            is_demo_data=True,
        )
        db.add(patient)
        db.flush()

    # 6. Active patient_bed_assignments
    pba = db.scalar(
        select(PatientBedAssignment).where(
            PatientBedAssignment.patient_id == patient.patient_id,
            PatientBedAssignment.bed_id == bed.bed_id,
            PatientBedAssignment.is_active.is_(True),
        )
    )
    if pba is None:
        db.add(
            PatientBedAssignment(
                patient_id=patient.patient_id,
                bed_id=bed.bed_id,
                assigned_at=now,
                is_active=True,
            )
        )

    # 7. Active care_assignments
    ca = db.scalar(
        select(CareAssignment).where(
            CareAssignment.patient_id == patient.patient_id,
            CareAssignment.nurse_id == nurse_thao.user_id,
            CareAssignment.is_active.is_(True),
        )
    )
    if ca is None:
        db.add(
            CareAssignment(
                patient_id=patient.patient_id,
                nurse_id=nurse_thao.user_id,
                shift_code="CA-SANG",
                started_at=now,
                is_active=True,
            )
        )

    db.commit()
    return {
        "room_id": room.room_id,
        "bed_id": bed.bed_id,
        "camera_id": camera.camera_id,
        "patient_id": patient.patient_id,
        "nurse_id": nurse_thao.user_id,
        "doctor_id": doc_minh.user_id,
    }


def main() -> None:
    with SessionLocal() as db:
        ids = seed_demo_data(db)
        print("Seeded AAL Telecare Stage 3 demo data successfully:", ids)


if __name__ == "__main__":
    main()
