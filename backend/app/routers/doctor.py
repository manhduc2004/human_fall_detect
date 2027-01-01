from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import require_role
from app.core.ws_manager import ws_manager
from app.db.enums import UserRole, WorkflowStatus
from app.db.models import Bed, Camera, CareAssignment, Incident, Patient, Room, User
from app.db.session import get_db
from app.schemas.auth import UserPublicDTO
from app.schemas.common import BedDTO, CameraPublicDTO, PatientBasicDTO, PatientDetailDTO, RoomDTO
from app.schemas.incident import IncidentPublicDTO, IncidentWithAuditDTO
from app.schemas.order import CreateOrderRequest, DoctorOrderDTO, UpdateOrderRequest
from app.schemas.views import DoctorCaseDetailDTO, DoctorOverviewDTO, PatientProfileResponseDTO
from app.services import audit_service, incident_service, order_service

router = APIRouter(
    prefix="/api/doctor",
    tags=["doctor"],
    dependencies=[Depends(require_role(UserRole.DOCTOR))],
)


def _get_mvp_entities(db: Session) -> tuple[Room, Bed, Camera, Patient]:
    room = db.scalar(select(Room).limit(1))
    bed = db.scalar(select(Bed).limit(1))
    camera = db.scalar(select(Camera).limit(1))
    patient = db.scalar(select(Patient).limit(1))
    if not room or not bed or not camera or not patient:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Dữ liệu phòng/giường/camera/bệnh nhân chưa được khởi tạo (chạy seed).",
        )
    return room, bed, camera, patient


def _find_patient(db: Session, patient_ref: str) -> Patient:
    try:
        UUID(patient_ref)
        is_uuid = True
    except ValueError:
        is_uuid = False

    if is_uuid:
        patient = db.scalar(select(Patient).where(Patient.patient_id == patient_ref))
    else:
        patient = db.scalar(select(Patient).where(Patient.patient_code == patient_ref))
    if patient is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy bệnh nhân.")
    return patient


@router.get("/overview", response_model=DoctorOverviewDTO)
def doctor_overview(db: Session = Depends(get_db)) -> DoctorOverviewDTO:
    incidents = list(db.scalars(select(Incident)).all())
    return DoctorOverviewDTO(
        escalated_count=sum(1 for i in incidents if i.workflow_status == WorkflowStatus.ESCALATED),
        order_issued_count=sum(
            1 for i in incidents if i.workflow_status == WorkflowStatus.ORDER_ISSUED
        ),
        resolved_count=sum(1 for i in incidents if i.workflow_status == WorkflowStatus.RESOLVED),
        total_incidents_count=len(incidents),
    )


@router.get("/cases", response_model=list[IncidentPublicDTO])
def doctor_cases(
    workflow_status: WorkflowStatus | None = Query(default=None),
    include_reviewed: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[IncidentPublicDTO]:
    stmt = select(Incident).order_by(Incident.detected_at.desc())
    if workflow_status is not None:
        stmt = stmt.where(Incident.workflow_status == workflow_status)
    elif include_reviewed:
        stmt = stmt.where(
            Incident.workflow_status.in_(
                [WorkflowStatus.ESCALATED, WorkflowStatus.ORDER_ISSUED, WorkflowStatus.RESOLVED]
            )
        )
    else:
        stmt = stmt.where(Incident.workflow_status == WorkflowStatus.ESCALATED)
    rows = list(db.scalars(stmt).all())
    return [incident_service.serialize_incident(i) for i in rows]


@router.get("/cases/{incident_id}", response_model=DoctorCaseDetailDTO)
def doctor_case_detail(incident_id: str, db: Session = Depends(get_db)) -> DoctorCaseDetailDTO:
    room, bed, _, patient = _get_mvp_entities(db)
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")
    orders = order_service.list_orders(db, incident_id=incident_id)
    logs = audit_service.serialize_audit_logs(db, incident_service.get_incident_audit_logs(db, incident_id))
    return DoctorCaseDetailDTO(
        room=RoomDTO.model_validate(room),
        bed=BedDTO.model_validate(bed),
        patient=PatientBasicDTO.model_validate(patient),
        incident=incident_service.serialize_incident(inc),
        orders=[order_service.serialize_order(db, o) for o in orders],
        audit_logs=logs,
    )


@router.get("/incidents/{incident_id}", response_model=IncidentWithAuditDTO)
def doctor_incident_audit(incident_id: str, db: Session = Depends(get_db)) -> IncidentWithAuditDTO:
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")
    logs = audit_service.serialize_audit_logs(db, incident_service.get_incident_audit_logs(db, incident_id))
    base = incident_service.serialize_incident(inc)
    return IncidentWithAuditDTO(**base.model_dump(), audit_logs=logs)


@router.get("/patients/{patient_id}", response_model=PatientProfileResponseDTO)
def doctor_patient_detail(patient_id: str, db: Session = Depends(get_db)) -> PatientProfileResponseDTO:
    room, bed, camera, _ = _get_mvp_entities(db)
    patient = _find_patient(db, patient_id)
    primary_doctor = db.get(User, patient.primary_doctor_id) if patient.primary_doctor_id else None
    care = db.scalar(
        select(CareAssignment).where(
            CareAssignment.patient_id == patient.patient_id,
            CareAssignment.is_active.is_(True),
        )
    )
    assigned_nurse = db.get(User, care.nurse_id) if care else None
    incidents = list(
        db.scalars(
            select(Incident)
            .where(Incident.patient_id == patient.patient_id)
            .order_by(Incident.detected_at.desc())
        ).all()
    )
    orders = order_service.list_orders(db)
    return PatientProfileResponseDTO(
        room=RoomDTO.model_validate(room),
        bed=BedDTO.model_validate(bed),
        camera=CameraPublicDTO.model_validate(camera),
        patient=PatientDetailDTO.model_validate(patient),
        primary_doctor=UserPublicDTO.model_validate(primary_doctor) if primary_doctor else None,
        assigned_nurse=UserPublicDTO.model_validate(assigned_nurse) if assigned_nurse else None,
        incidents=[incident_service.serialize_incident(i) for i in incidents],
        orders=[order_service.serialize_order(db, o) for o in orders],
    )


@router.get("/history", response_model=list[IncidentPublicDTO])
def doctor_history(
    include_all: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[IncidentPublicDTO]:
    stmt = select(Incident).order_by(Incident.detected_at.desc())
    if not include_all:
        stmt = stmt.where(
            Incident.workflow_status.in_([WorkflowStatus.RESOLVED, WorkflowStatus.FALSE_ALARM])
        )
    rows = list(db.scalars(stmt).all())
    return [incident_service.serialize_incident(i) for i in rows]


@router.post("/cases/{incident_id}/orders", response_model=DoctorOrderDTO, status_code=status.HTTP_201_CREATED)
async def doctor_create_order(
    incident_id: str,
    body: CreateOrderRequest,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: Session = Depends(get_db),
) -> DoctorOrderDTO:
    order, inc = order_service.create_order(
        db,
        incident_id=incident_id,
        doctor=current_user,
        assessment_note=body.assessment_note,
        order_content=body.order_content,
    )
    order_dto = order_service.serialize_order(db, order)
    inc_dto = incident_service.serialize_incident(inc)
    await ws_manager.broadcast("order.created", order_dto.model_dump(mode="json"))
    await ws_manager.broadcast("incident.updated", inc_dto.model_dump(mode="json"))
    return order_dto


@router.get("/orders", response_model=list[DoctorOrderDTO])
def doctor_list_orders(db: Session = Depends(get_db)) -> list[DoctorOrderDTO]:
    orders = order_service.list_orders(db)
    return [order_service.serialize_order(db, o) for o in orders]


@router.patch("/orders/{order_id}", response_model=DoctorOrderDTO)
async def doctor_update_order(
    order_id: str,
    body: UpdateOrderRequest,
    current_user: User = Depends(require_role(UserRole.DOCTOR)),
    db: Session = Depends(get_db),
) -> DoctorOrderDTO:
    order = order_service.update_order_by_doctor(
        db,
        order_id=order_id,
        doctor=current_user,
        new_status=body.status,
        append_note=body.append_note,
    )
    order_dto = order_service.serialize_order(db, order)
    await ws_manager.broadcast("order.updated", order_dto.model_dump(mode="json"))
    return order_dto
