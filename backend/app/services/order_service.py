from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.enums import AuditAction, OrderStatus, UserRole, WorkflowStatus
from app.db.models import DoctorOrder, Incident, User
from app.schemas.order import DoctorOrderDTO
from app.services.audit_service import append_audit_log


def serialize_order(db: Session, order: DoctorOrder) -> DoctorOrderDTO:
    doc = db.get(User, order.doctor_id)
    nurse = db.get(User, order.executed_by_nurse_id) if order.executed_by_nurse_id else None
    return DoctorOrderDTO(
        order_id=order.order_id,
        incident_id=order.incident_id,
        patient_id=order.patient_id,
        doctor_id=order.doctor_id,
        doctor_name=doc.full_name if doc else None,
        assessment_note=order.assessment_note,
        order_content=order.order_content,
        status=order.status,
        executed_by_nurse_id=order.executed_by_nurse_id,
        executed_by_nurse_name=nurse.full_name if nurse else None,
        executed_at=order.executed_at,
        execution_note=order.execution_note,
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


def create_order(
    db: Session,
    *,
    incident_id: str,
    doctor: User,
    assessment_note: str | None,
    order_content: str,
) -> tuple[DoctorOrder, Incident]:
    if doctor.role != UserRole.DOCTOR:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Bác sĩ được ban hành y lệnh.")
    inc = db.get(Incident, incident_id)
    if inc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy sự cố.")

    content = order_content.strip()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Nội dung y lệnh (order_content) là bắt buộc.",
        )

    now = datetime.now(timezone.utc)
    prev_status = inc.workflow_status

    order = DoctorOrder(
        incident_id=inc.incident_id,
        patient_id=inc.patient_id,  # Always taken from incident.patient_id
        doctor_id=doctor.user_id,
        assessment_note=assessment_note.strip() if assessment_note and assessment_note.strip() else None,
        order_content=content,
        status=OrderStatus.ISSUED,
    )
    db.add(order)
    db.flush()

    inc.workflow_status = WorkflowStatus.ORDER_ISSUED
    inc.updated_at = now

    append_audit_log(
        db,
        incident_id=inc.incident_id,
        action=AuditAction.DOCTOR_ORDER_ADDED,
        from_status=prev_status,
        to_status=WorkflowStatus.ORDER_ISSUED,
        actor=doctor,
        note=f"Bác sĩ ban hành y lệnh: {content}",
        metadata={"order_id": order.order_id},
    )

    db.commit()
    db.refresh(order)
    db.refresh(inc)
    return order, inc


def execute_order(
    db: Session,
    *,
    order_id: str,
    nurse: User,
    target_status: str,
    execution_note: str | None = None,
    close_incident: bool = True,
) -> tuple[DoctorOrder, Incident | None]:
    if nurse.role != UserRole.NURSE:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Điều dưỡng được thực hiện y lệnh.")
    order = db.get(DoctorOrder, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy y lệnh.")
    if order.status in (OrderStatus.COMPLETED, OrderStatus.CANCELLED):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Y lệnh đang ở trạng thái {order.status.value}, không thể cập nhật.",
        )

    now = datetime.now(timezone.utc)
    inc = db.get(Incident, order.incident_id)

    if target_status == "IN_PROGRESS":
        order.status = OrderStatus.IN_PROGRESS
        order.executed_by_nurse_id = nurse.user_id
        if execution_note and execution_note.strip():
            order.execution_note = execution_note.strip()
        order.updated_at = now
        if inc:
            append_audit_log(
                db,
                incident_id=inc.incident_id,
                action=AuditAction.ORDER_UPDATED,
                from_status=inc.workflow_status,
                to_status=inc.workflow_status,
                actor=nurse,
                note=order.execution_note or "Điều dưỡng bắt đầu thực hiện y lệnh.",
                metadata={"order_id": order.order_id, "order_status": "IN_PROGRESS"},
            )
    else:
        note = (
            execution_note.strip()
            if execution_note and execution_note.strip()
            else "Đã hoàn tất thực hiện theo y lệnh bác sĩ."
        )
        order.status = OrderStatus.COMPLETED
        order.executed_by_nurse_id = nurse.user_id
        order.executed_at = now
        order.execution_note = note
        order.updated_at = now

        if inc:
            prev_inc_status = inc.workflow_status
            append_audit_log(
                db,
                incident_id=inc.incident_id,
                action=AuditAction.ORDER_COMPLETED,
                from_status=prev_inc_status,
                to_status=prev_inc_status,
                actor=nurse,
                note=note,
                metadata={"order_id": order.order_id},
            )
            if close_incident and inc.workflow_status != WorkflowStatus.RESOLVED:
                inc.workflow_status = WorkflowStatus.RESOLVED
                inc.resolved_by = nurse.user_id
                inc.resolved_at = now
                inc.updated_at = now
                append_audit_log(
                    db,
                    incident_id=inc.incident_id,
                    action=AuditAction.RESOLVED,
                    from_status=prev_inc_status,
                    to_status=WorkflowStatus.RESOLVED,
                    actor=nurse,
                    note="Đã đóng sự cố sau khi hoàn tất y lệnh.",
                )

    db.commit()
    db.refresh(order)
    if inc:
        db.refresh(inc)
    return order, inc


def update_order_by_doctor(
    db: Session,
    *,
    order_id: str,
    doctor: User,
    new_status: str | None = None,
    append_note: str | None = None,
) -> DoctorOrder:
    if doctor.role != UserRole.DOCTOR:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Chỉ Bác sĩ được cập nhật y lệnh.")
    order = db.get(DoctorOrder, order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy y lệnh.")

    now = datetime.now(timezone.utc)
    inc = db.get(Incident, order.incident_id)

    if append_note and append_note.strip():
        extra = append_note.strip()
        order.assessment_note = (
            f"{order.assessment_note}\n[Bổ sung]: {extra}" if order.assessment_note else extra
        )
        order.updated_at = now
        if inc:
            append_audit_log(
                db,
                incident_id=inc.incident_id,
                action=AuditAction.NOTE_UPDATED,
                from_status=inc.workflow_status,
                to_status=inc.workflow_status,
                actor=doctor,
                note=f"Bác sĩ bổ sung ghi chú y lệnh: {extra}",
                metadata={"order_id": order.order_id},
            )

    if new_status == "CANCELLED":
        order.status = OrderStatus.CANCELLED
        order.updated_at = now
        if inc:
            append_audit_log(
                db,
                incident_id=inc.incident_id,
                action=AuditAction.ORDER_CANCELLED,
                from_status=inc.workflow_status,
                to_status=inc.workflow_status,
                actor=doctor,
                note=f"Bác sĩ hủy y lệnh {order.order_id}.",
                metadata={"order_id": order.order_id},
            )

    db.commit()
    db.refresh(order)
    return order


def list_orders(db: Session, incident_id: str | None = None) -> list[DoctorOrder]:
    stmt = select(DoctorOrder).order_by(DoctorOrder.created_at.desc())
    if incident_id:
        stmt = stmt.where(DoctorOrder.incident_id == incident_id)
    return list(db.scalars(stmt).all())
