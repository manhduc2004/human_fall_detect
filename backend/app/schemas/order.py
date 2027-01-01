from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

from app.db.enums import OrderStatus


class DoctorOrderDTO(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    order_id: str
    incident_id: str
    patient_id: str
    doctor_id: str
    doctor_name: str | None = None
    assessment_note: str | None = None
    order_content: str
    status: OrderStatus
    executed_by_nurse_id: str | None = None
    executed_by_nurse_name: str | None = None
    executed_at: datetime | None = None
    execution_note: str | None = None
    created_at: datetime
    updated_at: datetime


class CreateOrderRequest(BaseModel):
    assessment_note: str | None = None
    order_content: str = Field(min_length=1, max_length=2000)


class ExecuteOrderRequest(BaseModel):
    status: Literal["IN_PROGRESS", "COMPLETED"]
    execution_note: str | None = None
    close_incident: bool = True


class UpdateOrderRequest(BaseModel):
    status: Literal["CANCELLED"] | None = None
    append_note: str | None = None
