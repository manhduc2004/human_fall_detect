from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.ai.interfaces import Stage2Job
from app.ai.mock_provider import write_mock_snapshot
from app.core.config import get_settings
from app.db.enums import (
    AuditAction,
    CameraStatus,
    IncidentPriority,
    PipelineEventStatus,
    PipelineSource,
    Stage2Status,
    WorkflowStatus,
)
from app.db.models import AiPipelineLog, Camera, Incident, IncidentAuditLog, Patient
from app.services import audit_service, camera_service, incident_service
from app.workers.stage2_queue import Stage2QueueWorker

FORBIDDEN_FIELDS = {
    "password_hash",
    "stream_url_ref",
    "roi_config",
    "raw_payload",
    "event_code",
    "event_key",
    "model_version_info",
}


def _assert_no_forbidden_keys(payload: Any) -> None:
    text = json.dumps(payload, ensure_ascii=False)
    for field in FORBIDDEN_FIELDS:
        assert f'"{field}"' not in text, f"Forbidden backend-only field leaked: {field}"


def _login(client: TestClient, username: str, password: str = "demo123") -> str:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200, res.text
    _assert_no_forbidden_keys(res.json())
    return res.json()["access_token"]


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# 1. Auth: valid, wrong password (401), locked account is_active=false (403)
def test_1_auth_login_and_locked_account(client: TestClient):
    ok_res = client.post("/api/auth/login", json={"username": "dd.thao", "password": "demo123"})
    assert ok_res.status_code == 200
    _assert_no_forbidden_keys(ok_res.json())
    assert ok_res.json()["user"]["role"] == "NURSE"

    bad_pw = client.post("/api/auth/login", json={"username": "dd.thao", "password": "wrong"})
    assert bad_pw.status_code == 401

    locked = client.post("/api/auth/login", json={"username": "dd.khoa", "password": "demo123"})
    assert locked.status_code == 403


# 2. RBAC & Data sanitization (no backend-only fields leaked)
def test_2_rbac_and_no_sensitive_field_leak(client: TestClient):
    nurse_token = _login(client, "dd.thao")
    doctor_token = _login(client, "bs.minh")

    # Cross-role forbidden
    assert client.get("/api/doctor/overview", headers=_auth_header(nurse_token)).status_code == 403
    assert client.get("/api/doctor/cases", headers=_auth_header(nurse_token)).status_code == 403
    assert client.get("/api/nurse/overview", headers=_auth_header(doctor_token)).status_code == 403
    assert client.get("/api/nurse/monitor", headers=_auth_header(doctor_token)).status_code == 403

    # Allowed endpoints must not leak forbidden fields
    mon = client.get("/api/nurse/monitor", headers=_auth_header(nurse_token))
    assert mon.status_code == 200
    mon_data = mon.json()
    _assert_no_forbidden_keys(mon_data)
    assert "medical_summary" not in mon_data["patient"]

    pat = client.get("/api/nurse/patients/PT-001", headers=_auth_header(nurse_token))
    assert pat.status_code == 200
    _assert_no_forbidden_keys(pat.json())
    assert pat.json()["patient"]["medical_summary"]


# 3. Stage 1 creates 1 incident -> Stage 2 updates SAME incident_id
def test_3_stage1_creates_one_incident_stage2_updates_same(test_db_factory):
    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        pat = db.scalar(select(Patient).limit(1))
        inc, is_dup = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-test-001",
            candidate_id="cand-test-001",
            stream_timestamp_ms=12000,
            rf_score=0.81,
            gate_reason="Test Stage 1 trigger",
            snapshot_path=None,
            broadcast=False,
        )
        assert not is_dup
        assert inc is not None
        assert inc.stage2_status == Stage2Status.PENDING_ANALYSIS
        inc_id = inc.incident_id

        updated = incident_service.update_from_stage2(
            db,
            incident_id=inc_id,
            stage2_status=Stage2Status.COMPLETED,
            surface_label="Sàn gạch (Tile)",
            surface_confidence=None,
            priority_level=IncidentPriority.HIGH,
            latency_ms=95,
            broadcast=False,
        )
        assert updated is not None
        assert updated.incident_id == inc_id
        assert updated.stage2_status == Stage2Status.COMPLETED
        assert updated.surface_label == "Sàn gạch (Tile)"
        assert updated.surface_confidence is None

        total = len(list(db.scalars(select(Incident)).all()))
        assert total == 1


# 4. Duplicate event_key blocked + DUPLICATE_EVENT logged
def test_4_duplicate_event_key_blocked(test_db_factory):
    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        pat = db.scalar(select(Patient).limit(1))
        inc1, dup1 = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-dup-001",
            candidate_id="cand-dup-001",
            stream_timestamp_ms=5000,
            rf_score=0.75,
            gate_reason="First event",
            snapshot_path=None,
            broadcast=False,
        )
        inc2, dup2 = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-dup-001",
            candidate_id="cand-dup-001",
            stream_timestamp_ms=5100,
            rf_score=0.76,
            gate_reason="Duplicate event",
            snapshot_path=None,
            broadcast=False,
        )
        assert not dup1
        assert dup2
        assert inc1 is not None and inc2 is not None
        assert inc1.incident_id == inc2.incident_id
        assert len(list(db.scalars(select(Incident)).all())) == 1

        dup_logs = list(
            db.scalars(select(AiPipelineLog).where(AiPipelineLog.event_code == "DUPLICATE_EVENT")).all()
        )
        assert len(dup_logs) == 1


# 5. Camera disconnect / reconnect updates cameras.status & ai_pipeline_logs
def test_5_camera_disconnect_and_reconnect(test_db_factory):
    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        camera_service.update_camera_status(db, cam, CameraStatus.OFFLINE, broadcast=False)
        assert cam.status == CameraStatus.OFFLINE

        camera_service.update_camera_status(db, cam, CameraStatus.ONLINE, broadcast=False)
        assert cam.status == CameraStatus.ONLINE

        codes = {
            row.event_code
            for row in db.scalars(
                select(AiPipelineLog).where(AiPipelineLog.source == PipelineSource.CAMERA)
            ).all()
        }
        assert "CAM_DISCONNECTED" in codes
        assert "CAM_RECONNECTED" in codes


# 6. Stage 1 timeout, Stage 2 timeout & queue.Full keep HIGH alert and allow Nurse workflow
def test_6_timeouts_and_queue_full(client: TestClient, test_db_factory):
    nurse_token = _login(client, "dd.thao")
    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        pat = db.scalar(select(Patient).limit(1))

        # Stage 1 timeout logged
        audit_service.log_pipeline_event(
            db,
            source=PipelineSource.STAGE1_AI,
            event_status=PipelineEventStatus.TIMEOUT,
            event_code="STAGE1_TIMEOUT",
            message="Stage 1 inference timed out",
            camera_id=cam.camera_id,
            latency_ms=8000,
        )
        db.commit()

        # Incident A: Stage 2 timeout
        inc_a, _ = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-s2-timeout",
            candidate_id="cand-s2-timeout",
            stream_timestamp_ms=10000,
            rf_score=None,
            gate_reason="Test timeout",
            snapshot_path=None,
            broadcast=False,
        )
        incident_service.update_from_stage2(
            db,
            incident_id=inc_a.incident_id,
            stage2_status=Stage2Status.TIMEOUT,
            surface_label=None,
            priority_level=IncidentPriority.HIGH,
            event_code="STAGE2_TIMEOUT",
            broadcast=False,
        )

        # Incident B: Stage 2 queue.Full (bounded maxsize=1, worker not started so queue fills)
        q_worker = Stage2QueueWorker(test_db_factory, ai_mode="mock", maxsize=1)
        inc_b, _ = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-qfull-1",
            candidate_id="cand-qfull-1",
            stream_timestamp_ms=11000,
            rf_score=None,
            gate_reason="Queue fill 1",
            snapshot_path=None,
            broadcast=False,
        )
        inc_c, _ = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-qfull-2",
            candidate_id="cand-qfull-2",
            stream_timestamp_ms=12000,
            rf_score=None,
            gate_reason="Queue fill 2",
            snapshot_path=None,
            broadcast=False,
        )
        assert q_worker.enqueue(Stage2Job(incident_id=inc_b.incident_id)) is True
        assert q_worker.enqueue(Stage2Job(incident_id=inc_c.incident_id)) is False

        db.expire_all()
        refreshed_c = db.get(Incident, inc_c.incident_id)
        assert refreshed_c.stage2_status == Stage2Status.SKIPPED
        assert refreshed_c.priority_level == IncidentPriority.HIGH
        inc_a_id = inc_a.incident_id

    # Nurse can still acknowledge incident even after Stage 2 timeout
    ack = client.post(
        f"/api/nurse/incidents/{inc_a_id}/acknowledge",
        headers=_auth_header(nurse_token),
        json={"nurse_note": "Kiểm tra trực tiếp dù Stage 2 timeout"},
    )
    assert ack.status_code == 200
    assert ack.json()["workflow_status"] == "ACKNOWLEDGED"


# 7. Mute / Unmute logs audit ONLY and NEVER changes workflow_status
def test_7_mute_unmute_never_changes_workflow_status(client: TestClient, test_db_factory):
    nurse_token = _login(client, "dd.thao")
    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        pat = db.scalar(select(Patient).limit(1))
        inc, _ = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-mute-1",
            candidate_id="cand-mute-1",
            stream_timestamp_ms=20000,
            rf_score=0.8,
            gate_reason="Mute test",
            snapshot_path=None,
            broadcast=False,
        )
        inc_id = inc.incident_id

    m = client.post(f"/api/nurse/incidents/{inc_id}/mute", headers=_auth_header(nurse_token))
    assert m.status_code == 200
    assert m.json()["workflow_status"] == "PENDING"

    u = client.post(f"/api/nurse/incidents/{inc_id}/unmute", headers=_auth_header(nurse_token))
    assert u.status_code == 200
    assert u.json()["workflow_status"] == "PENDING"

    detail = client.get(f"/api/nurse/incidents/{inc_id}", headers=_auth_header(nurse_token))
    actions = [a["action"] for a in detail.json()["audit_logs"]]
    assert "MUTED_ALERT" in actions
    assert "UNMUTED_ALERT" in actions


# 8. False alarm requires false_alarm_reason (422 if empty, FALSE_ALARM + audit if provided)
def test_8_false_alarm_validation(client: TestClient, test_db_factory):
    nurse_token = _login(client, "dd.thao")
    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        pat = db.scalar(select(Patient).limit(1))
        inc, _ = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-false-1",
            candidate_id="cand-false-1",
            stream_timestamp_ms=25000,
            rf_score=0.65,
            gate_reason="False alarm test",
            snapshot_path=None,
            broadcast=False,
        )
        inc_id = inc.incident_id

    # Missing reason -> 422
    bad = client.post(
        f"/api/nurse/incidents/{inc_id}/verify",
        headers=_auth_header(nurse_token),
        json={"decision": "FALSE_ALARM", "false_alarm_reason": "   "},
    )
    assert bad.status_code == 422

    # Valid reason -> FALSE_ALARM + audit
    ok = client.post(
        f"/api/nurse/incidents/{inc_id}/verify",
        headers=_auth_header(nurse_token),
        json={"decision": "FALSE_ALARM", "false_alarm_reason": "Bệnh nhân cúi xuống nhặt dép"},
    )
    assert ok.status_code == 200
    assert ok.json()["workflow_status"] == "FALSE_ALARM"
    assert ok.json()["false_alarm_reason"] == "Bệnh nhân cúi xuống nhặt dép"


# 9. Full E2E flow: Nurse -> Doctor -> Nurse resolve + persistence in new DB session
def test_9_e2e_workflow_and_persistence(client: TestClient, test_db_factory):
    nurse_token = _login(client, "dd.thao")
    doctor_token = _login(client, "bs.minh")

    snap_file = write_mock_snapshot(get_settings().snapshots_dir, "test_e2e_snap.png")

    with test_db_factory() as db:
        cam = db.scalar(select(Camera).limit(1))
        pat = db.scalar(select(Patient).limit(1))
        inc, _ = incident_service.create_from_stage1(
            db,
            camera=cam,
            patient=pat,
            event_key="CAM-P01-G01:cand-e2e-1",
            candidate_id="cand-e2e-1",
            stream_timestamp_ms=30000,
            rf_score=0.88,
            gate_reason="E2E fall",
            snapshot_path=snap_file,
            broadcast=False,
        )
        inc_id = inc.incident_id

    # Snapshot endpoint authenticated check
    snap_res = client.get(f"/api/incidents/{inc_id}/snapshot", headers=_auth_header(nurse_token))
    assert snap_res.status_code == 200

    # Nurse acknowledges
    r1 = client.post(
        f"/api/nurse/incidents/{inc_id}/acknowledge",
        headers=_auth_header(nurse_token),
        json={"nurse_note": "Đã tiếp nhận"},
    )
    assert r1.status_code == 200
    assert r1.json()["workflow_status"] == "ACKNOWLEDGED"

    # Nurse confirms fall
    r2 = client.post(
        f"/api/nurse/incidents/{inc_id}/verify",
        headers=_auth_header(nurse_token),
        json={"decision": "CONFIRMED_FALL", "nurse_note": "Xác nhận trượt ngã cạnh giường"},
    )
    assert r2.status_code == 200
    assert r2.json()["nurse_verified_fall"] is True

    # Nurse escalates to Doctor
    r3 = client.post(
        f"/api/nurse/incidents/{inc_id}/escalate",
        headers=_auth_header(nurse_token),
        json={"nurse_note": "Chuyển BS. Minh kiểm tra thêm"},
    )
    assert r3.status_code == 200
    assert r3.json()["workflow_status"] == "ESCALATED"

    # Doctor sees escalated case and issues order
    cases = client.get("/api/doctor/cases", headers=_auth_header(doctor_token))
    assert cases.status_code == 200
    assert any(c["incident_id"] == inc_id for c in cases.json())

    ord_res = client.post(
        f"/api/doctor/cases/{inc_id}/orders",
        headers=_auth_header(doctor_token),
        json={
            "assessment_note": "Bệnh nhân tỉnh táo, theo dõi sát.",
            "order_content": "Đo huyết áp và kiểm tra tri giác mỗi 2 giờ.",
        },
    )
    assert ord_res.status_code == 201
    order_id = ord_res.json()["order_id"]

    # Nurse executes order and closes incident
    exec_res = client.patch(
        f"/api/nurse/orders/{order_id}/execute",
        headers=_auth_header(nurse_token),
        json={
            "status": "COMPLETED",
            "execution_note": "Đã đo HA 125/78 mmHg ổn định.",
            "close_incident": True,
        },
    )
    assert exec_res.status_code == 200
    assert exec_res.json()["status"] == "COMPLETED"

    # Verify persistence in a brand new DB session
    with test_db_factory() as verify_db:
        persisted_inc = verify_db.get(Incident, inc_id)
        assert persisted_inc is not None
        assert persisted_inc.workflow_status == WorkflowStatus.RESOLVED
        audit_actions = [
            a.action
            for a in verify_db.scalars(
                select(IncidentAuditLog)
                .where(IncidentAuditLog.incident_id == inc_id)
                .order_by(IncidentAuditLog.created_at.asc())
            ).all()
        ]
        for expected in (
            AuditAction.INCIDENT_CREATED,
            AuditAction.ACKNOWLEDGED,
            AuditAction.CONFIRMED_FALL,
            AuditAction.ESCALATED_TO_DOCTOR,
            AuditAction.DOCTOR_ORDER_ADDED,
            AuditAction.ORDER_COMPLETED,
            AuditAction.RESOLVED,
        ):
            assert expected in audit_actions
