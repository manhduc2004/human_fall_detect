import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  FileText,
  History,
  Home,
  Lock,
  LogOut,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  User,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
  ClipboardCheck,
  Send,
  AlertCircle,
  Ban,
  BedDouble,
  Layers,
  Info,
  Beaker
} from 'lucide-react';

// ============================================================================
// CONSTANTS & DESIGN TOKENS
// ============================================================================
const STORAGE_KEY = 'aal_telecare_stage3_db_v2';
const SESSION_KEY = 'aal_telecare_stage3_session_v2';

// Helper: VN DateTime formatting
const formatVNDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const formatVNTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const formatStreamOffset = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `+${mm}:${ss}`;
};

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// Deterministic snapshot generator for historical seed incidents (no external URLs)
function generateSeedSnapshot(label, isFall = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Dark privacy camera backdrop
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 640, 360);

  // Subtle floor grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 640; x += 40) {
    ctx.beginPath(); ctx.moveTo(x, 180); ctx.lineTo(x, 360); ctx.stroke();
  }
  for (let y = 180; y <= 360; y += 30) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(640, y); ctx.stroke();
  }

  // Bed region
  ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2;
  ctx.fillRect(70, 120, 210, 110);
  ctx.strokeRect(70, 120, 210, 110);
  ctx.fillStyle = '#BAE6FD';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('BED-01 · Vùng giường', 82, 142);

  // Pose skeleton
  ctx.strokeStyle = isFall ? '#F87171' : '#94A3B8';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  if (isFall) {
    // Fallen pose on floor
    ctx.beginPath(); ctx.arc(365, 278, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(381, 282); ctx.lineTo(445, 290); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(395, 284); ctx.lineTo(410, 315); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(445, 290); ctx.lineTo(498, 305); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(445, 290); ctx.lineTo(486, 270); ctx.stroke();
  } else {
    // Bending ADL pose
    ctx.beginPath(); ctx.arc(385, 210, 15, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(385, 225); ctx.lineTo(355, 268); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(378, 236); ctx.lineTo(410, 278); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(355, 268); ctx.lineTo(345, 318); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(355, 268); ctx.lineTo(382, 316); ctx.stroke();
  }

  // Header overlay
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fillRect(0, 0, 640, 38);
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`SNAPSHOT SỰ KIỆN · CAM-P01-G01 · ${label}`, 16, 24);
  return canvas.toDataURL('image/png');
}

// Seed Database matching exact PostgreSQL schema `aal_telecare_stage3`
function createSeedDB() {
  const now = Date.now();
  const h = (hrs) => new Date(now - hrs * 3600 * 1000).toISOString();

  const incResolvedId = 'inc-seed-001';
  const incFalseId = 'inc-seed-002';

  let snapResolved = '';
  let snapFalse = '';
  if (typeof document !== 'undefined') {
    try {
      snapResolved = generateSeedSnapshot('26/12/2026 21:14:22', true);
      snapFalse = generateSeedSnapshot('27/12/2026 07:42:10', false);
    } catch {
      snapResolved = '';
      snapFalse = '';
    }
  }

  return {
    users: [
      {
        user_id: 'u-nurse-01',
        username: 'dd.thao',
        password_hash: 'demo_hash$dd.thao$demo123', // NEVER render to UI
        full_name: 'ĐD. Nguyễn Thị Thảo',
        role: 'NURSE',
        department: 'Khoa Lão khoa',
        specialty: null,
        internal_ext: '101',
        phone: '0902 101 101',
        shift_code: 'CA-SANG',
        is_active: true,
        created_at: h(720),
        updated_at: h(24)
      },
      {
        user_id: 'u-doc-01',
        username: 'bs.minh',
        password_hash: 'demo_hash$bs.minh$demo123', // NEVER render to UI
        full_name: 'BS. Trần Quang Minh',
        role: 'DOCTOR',
        department: 'Khoa Lão khoa',
        specialty: 'Lão khoa & Nội tổng quát',
        internal_ext: '104',
        phone: '0902 104 104',
        shift_code: 'CA-SANG',
        is_active: true,
        created_at: h(720),
        updated_at: h(24)
      },
      {
        user_id: 'u-nurse-locked',
        username: 'dd.khoa',
        password_hash: 'demo_hash$dd.khoa$demo123', // NEVER render to UI
        full_name: 'ĐD. Tài khoản tạm khóa',
        role: 'NURSE',
        department: 'Khoa Lão khoa',
        specialty: null,
        internal_ext: '109',
        phone: '0902 109 109',
        shift_code: 'CA-TOI',
        is_active: false,
        created_at: h(500),
        updated_at: h(10)
      }
    ],
    rooms: [
      {
        room_id: 'r-01',
        room_code: 'ROOM-01',
        room_name: 'Phòng 01',
        building: 'Tòa A',
        floor: 'Tầng 3',
        department: 'Khoa Lão khoa',
        created_at: h(720)
      }
    ],
    beds: [
      {
        bed_id: 'b-01',
        room_id: 'r-01',
        bed_code: 'BED-01',
        bed_label: 'Giường 01',
        status: 'OCCUPIED',
        created_at: h(720)
      }
    ],
    cameras: [
      {
        camera_id: 'c-01',
        camera_code: 'CAM-P01-G01',
        room_id: 'r-01',
        bed_id: 'b-01',
        stream_protocol: 'RTSP',
        stream_url_ref: 'ENV:CAM_P01_G01_RTSP_URL', // HIDDEN from UI
        resolution: '1280x720',
        target_fps: 25,
        roi_config: { bed_zone: [0.1, 0.3, 0.45, 0.7] }, // HIDDEN from UI
        status: 'ONLINE',
        last_heartbeat_at: new Date(now).toISOString(),
        is_active: true,
        created_at: h(720),
        updated_at: new Date(now).toISOString()
      }
    ],
    patients: [
      {
        patient_id: 'p-01',
        patient_code: 'PT-001',
        full_name: 'Nguyễn Minh An',
        dob: '1948-05-12',
        gender: 'Nam',
        fall_risk_level: 'HIGH',
        primary_doctor_id: 'u-doc-01',
        emergency_contact_name: 'Nguyễn Minh Tuấn (con trai)',
        emergency_contact_phone: '0901 234 567',
        medical_summary:
          'Tăng huyết áp độ II đang điều trị ổn định; tiền sử choáng tư thế khi ngồi dậy đột ngột; hạn chế tự đi lại một mình vào ban đêm.',
        is_demo_data: true,
        created_at: h(300),
        updated_at: h(24)
      }
    ],
    patient_bed_assignments: [
      {
        assignment_id: 'pba-01',
        patient_id: 'p-01',
        bed_id: 'b-01',
        assigned_at: h(168),
        released_at: null,
        is_active: true
      }
    ],
    care_assignments: [
      {
        care_assignment_id: 'ca-01',
        patient_id: 'p-01',
        nurse_id: 'u-nurse-01',
        shift_code: 'CA-SANG',
        started_at: h(4),
        ended_at: null,
        is_active: true
      }
    ],
    // Seed 2 historical incidents (RESOLVED + FALSE_ALARM). NO active PENDING alert at startup.
    incidents: [
      {
        incident_id: incResolvedId,
        event_key: 'CAM-P01-G01::cand-seed-001', // HIDDEN from UI
        candidate_id: 'cand-seed-001',
        camera_id: 'c-01',
        room_id: 'r-01',
        bed_id: 'b-01',
        patient_id: 'p-01',
        detected_at: h(15.2),
        stream_timestamp_ms: 142000,
        stage1_status: 'FALL_CONFIRMED',
        rf_score: null,
        gate_reason: 'Bất động > 3.0s sau thay đổi tư thế đột ngột cạnh giường',
        stage2_status: 'COMPLETED',
        surface_label: 'Sàn gạch (Tile)',
        surface_confidence: null,
        surface_updated_at: h(15.19),
        snapshot_path: snapResolved,
        priority_level: 'HIGH',
        workflow_status: 'RESOLVED',
        nurse_verified_fall: true,
        false_alarm_reason: null,
        nurse_note: 'Bệnh nhân trượt chân nhẹ khi ngồi dậy lấy nước buổi tối. Đã kiểm tra ý thức tỉnh táo, chưa ghi nhận chấn thương nhìn thấy. Đã chuyển BS. Minh đánh giá.',
        acknowledged_by: 'u-nurse-01',
        acknowledged_at: h(15.18),
        verified_by: 'u-nurse-01',
        verified_at: h(15.15),
        escalated_to_doctor_id: 'u-doc-01',
        escalated_at: h(15.12),
        resolved_by: 'u-nurse-01',
        resolved_at: h(14.0),
        model_version_info: { stage1: 'yolov8n-pose+rf-v1.0', stage2: 'florence2-surface-ft' }, // HIDDEN
        created_at: h(15.2),
        updated_at: h(14.0)
      },
      {
        incident_id: incFalseId,
        event_key: 'CAM-P01-G01::cand-seed-002', // HIDDEN from UI
        candidate_id: 'cand-seed-002',
        camera_id: 'c-01',
        room_id: 'r-01',
        bed_id: 'b-01',
        patient_id: 'p-01',
        detected_at: h(4.7),
        stream_timestamp_ms: 58000,
        stage1_status: 'FALL_CONFIRMED',
        rf_score: null,
        gate_reason: 'Hạ thấp trọng tâm nhanh gần vùng sàn',
        stage2_status: 'COMPLETED',
        surface_label: 'Sàn gạch (Tile)',
        surface_confidence: null,
        surface_updated_at: h(4.69),
        snapshot_path: snapFalse,
        priority_level: 'HIGH',
        workflow_status: 'FALSE_ALARM',
        nurse_verified_fall: false,
        false_alarm_reason: 'Bệnh nhân cúi xuống nhặt dép',
        nurse_note: 'Quan sát trực tiếp thấy bệnh nhân tự đứng dậy bình thường sau khi nhặt dép.',
        acknowledged_by: 'u-nurse-01',
        acknowledged_at: h(4.68),
        verified_by: 'u-nurse-01',
        verified_at: h(4.65),
        escalated_to_doctor_id: null,
        escalated_at: null,
        resolved_by: 'u-nurse-01',
        resolved_at: h(4.65),
        model_version_info: { stage1: 'yolov8n-pose+rf-v1.0', stage2: 'florence2-surface-ft' }, // HIDDEN
        created_at: h(4.7),
        updated_at: h(4.65)
      }
    ],
    doctor_orders: [
      {
        order_id: 'ord-seed-001',
        incident_id: incResolvedId,
        patient_id: 'p-01',
        doctor_id: 'u-doc-01',
        assessment_note: 'Bệnh nhân tỉnh táo, tiếp xúc tốt, không đau đầu, chưa có dấu hiệu tổn thương xương khớp rõ ràng sau trượt chân.',
        order_content: 'Theo dõi huyết áp và tri giác mỗi 2 giờ trong 12 giờ tới; hỗ trợ bệnh nhân khi rời giường, bật đèn ngủ dịu ban đêm.',
        status: 'COMPLETED',
        executed_by_nurse_id: 'u-nurse-01',
        executed_at: h(14.0),
        execution_note: 'Đã đo huyết áp 125/78 mmHg ổn định, bệnh nhân nghỉ ngơi an toàn.',
        created_at: h(15.05),
        updated_at: h(14.0)
      }
    ],
    incident_audit_logs: [
      {
        audit_id: 'aud-001',
        incident_id: incResolvedId,
        actor_id: null,
        actor_role_snapshot: 'SYSTEM',
        action: 'INCIDENT_CREATED',
        from_status: null,
        to_status: 'PENDING',
        note: 'Stage 1 xác nhận nghi ngờ té ngã tại Phòng 01 · Giường 01.',
        metadata: {},
        created_at: h(15.2)
      },
      {
        audit_id: 'aud-002',
        incident_id: incResolvedId,
        actor_id: null,
        actor_role_snapshot: 'SYSTEM',
        action: 'STAGE2_UPDATED',
        from_status: 'PENDING',
        to_status: 'PENDING',
        note: 'Stage 2 hoàn tất phân tích bề mặt: Sàn gạch (Tile).',
        metadata: {},
        created_at: h(15.19)
      },
      {
        audit_id: 'aud-003',
        incident_id: incResolvedId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'ACKNOWLEDGED',
        from_status: 'PENDING',
        to_status: 'ACKNOWLEDGED',
        note: 'Điều dưỡng đã tiếp nhận cảnh báo.',
        metadata: {},
        created_at: h(15.18)
      },
      {
        audit_id: 'aud-004',
        incident_id: incResolvedId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'CONFIRMED_FALL',
        from_status: 'ACKNOWLEDGED',
        to_status: 'ACKNOWLEDGED',
        note: 'Xác nhận bệnh nhân trượt ngã nhẹ cạnh giường.',
        metadata: {},
        created_at: h(15.15)
      },
      {
        audit_id: 'aud-005',
        incident_id: incResolvedId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'ESCALATED_TO_DOCTOR',
        from_status: 'ACKNOWLEDGED',
        to_status: 'ESCALATED',
        note: 'Chuyển BS. Trần Quang Minh đánh giá.',
        metadata: {},
        created_at: h(15.12)
      },
      {
        audit_id: 'aud-006',
        incident_id: incResolvedId,
        actor_id: 'u-doc-01',
        actor_role_snapshot: 'DOCTOR',
        action: 'DOCTOR_ORDER_ADDED',
        from_status: 'ESCALATED',
        to_status: 'ORDER_ISSUED',
        note: 'BS. Minh đã gửi đánh giá & y lệnh theo dõi.',
        metadata: {},
        created_at: h(15.05)
      },
      {
        audit_id: 'aud-007',
        incident_id: incResolvedId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'ORDER_COMPLETED',
        from_status: 'ORDER_ISSUED',
        to_status: 'ORDER_ISSUED',
        note: 'Hoàn tất y lệnh theo dõi huyết áp.',
        metadata: {},
        created_at: h(14.01)
      },
      {
        audit_id: 'aud-008',
        incident_id: incResolvedId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'RESOLVED',
        from_status: 'ORDER_ISSUED',
        to_status: 'RESOLVED',
        note: 'Đóng sự cố an toàn.',
        metadata: {},
        created_at: h(14.0)
      },
      {
        audit_id: 'aud-009',
        incident_id: incFalseId,
        actor_id: null,
        actor_role_snapshot: 'SYSTEM',
        action: 'INCIDENT_CREATED',
        from_status: null,
        to_status: 'PENDING',
        note: 'Stage 1 xác nhận ứng viên ngã.',
        metadata: {},
        created_at: h(4.7)
      },
      {
        audit_id: 'aud-010',
        incident_id: incFalseId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'ACKNOWLEDGED',
        from_status: 'PENDING',
        to_status: 'ACKNOWLEDGED',
        note: 'Điều dưỡng kiểm tra nhanh.',
        metadata: {},
        created_at: h(4.68)
      },
      {
        audit_id: 'aud-011',
        incident_id: incFalseId,
        actor_id: 'u-nurse-01',
        actor_role_snapshot: 'NURSE',
        action: 'MARKED_FALSE_ALARM',
        from_status: 'ACKNOWLEDGED',
        to_status: 'FALSE_ALARM',
        note: 'Lý do: Bệnh nhân cúi xuống nhặt dép',
        metadata: {},
        created_at: h(4.65)
      }
    ],
    // Internal backend log table — NEVER render raw_payload or event_code to Nurse/Doctor UI
    ai_pipeline_logs: [
      {
        log_id: 'log-seed-001',
        camera_id: 'c-01',
        incident_id: incResolvedId,
        source: 'STAGE1_AI',
        event_status: 'INFO',
        event_code: 'STAGE1_CONFIRMED',
        message: 'Pipeline seeded',
        latency_ms: 42,
        raw_payload: { note: 'internal backend only' },
        created_at: h(15.2)
      }
    ]
  };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDB();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.incidents)) {
      const seed = createSeedDB();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return parsed;
  } catch {
    return createSeedDB();
  }
}

function saveDB(db) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    console.warn('Could not persist DB:', e);
  }
}

// ============================================================================
// STATUS BADGE MAPPINGS (Color + Icon + Vietnamese Label)
// ============================================================================
const WORKFLOW_BADGE = {
  PENDING: { label: 'Chờ điều dưỡng', bg: 'bg-[#FEF2F2]', text: 'text-[#DC2626]', border: 'border-[#FECACA]', Icon: AlertTriangle },
  ACKNOWLEDGED: { label: 'Đã tiếp nhận', bg: 'bg-[#ECFEFF]', text: 'text-[#0E7490]', border: 'border-[#A5F3FC]', Icon: CheckCircle2 },
  FALSE_ALARM: { label: 'Báo nhầm', bg: 'bg-[#F1F5F9]', text: 'text-[#475569]', border: 'border-[#CBD5E1]', Icon: Ban },
  ESCALATED: { label: 'Đã chuyển Bác sĩ', bg: 'bg-[#FFFBEB]', text: 'text-[#D97706]', border: 'border-[#FDE68A]', Icon: Stethoscope },
  ORDER_ISSUED: { label: 'Đã có y lệnh', bg: 'bg-[#F0FDF4]', text: 'text-[#16A34A]', border: 'border-[#BBF7D0]', Icon: FileText },
  RESOLVED: { label: 'Đã đóng sự cố', bg: 'bg-[#F0FDF4]', text: 'text-[#15803D]', border: 'border-[#BBF7D0]', Icon: ShieldCheck }
};

const STAGE1_BADGE = {
  NORMAL: { label: 'Đang giám sát', bg: 'bg-[#F0FDF4]', text: 'text-[#16A34A]', border: 'border-[#BBF7D0]', Icon: CheckCircle2 },
  RF_CANDIDATE: { label: 'Nghi ngờ', bg: 'bg-[#FFFBEB]', text: 'text-[#D97706]', border: 'border-[#FDE68A]', Icon: AlertCircle },
  VERIFYING: { label: 'Đang xác minh', bg: 'bg-[#FFFBEB]', text: 'text-[#B45309]', border: 'border-[#FCD34D]', Icon: RefreshCw },
  FALL_CONFIRMED: { label: 'AI xác nhận ngã', bg: 'bg-[#FEF2F2]', text: 'text-[#DC2626]', border: 'border-[#FECACA]', Icon: AlertTriangle },
  TIMEOUT: { label: 'Cảnh báo AI tạm gián đoạn', bg: 'bg-[#FFFBEB]', text: 'text-[#D97706]', border: 'border-[#FDE68A]', Icon: Clock },
  MODEL_UNAVAILABLE: { label: 'AI tạm gián đoạn', bg: 'bg-[#F1F5F9]', text: 'text-[#475569]', border: 'border-[#CBD5E1]', Icon: AlertCircle }
};

const ORDER_BADGE = {
  ISSUED: { label: 'Mới ban hành', bg: 'bg-[#ECFEFF]', text: 'text-[#0E7490]', border: 'border-[#A5F3FC]', Icon: FileText },
  IN_PROGRESS: { label: 'Đang thực hiện', bg: 'bg-[#FFFBEB]', text: 'text-[#D97706]', border: 'border-[#FDE68A]', Icon: Clock },
  COMPLETED: { label: 'Hoàn tất', bg: 'bg-[#F0FDF4]', text: 'text-[#16A34A]', border: 'border-[#BBF7D0]', Icon: CheckCircle2 },
  CANCELLED: { label: 'Đã hủy', bg: 'bg-[#F1F5F9]', text: 'text-[#64748B]', border: 'border-[#CBD5E1]', Icon: Ban }
};

const AUDIT_ACTION_LABEL = {
  INCIDENT_CREATED: 'Tạo sự cố mới',
  STAGE2_UPDATED: 'Cập nhật bề mặt Stage 2',
  MUTED_ALERT: 'Tắt âm báo (không xác nhận)',
  UNMUTED_ALERT: 'Bật lại âm báo',
  ACKNOWLEDGED: 'Điều dưỡng tiếp nhận',
  MARKED_FALSE_ALARM: 'Đánh dấu báo nhầm',
  CONFIRMED_FALL: 'Xác nhận ngã thực tế',
  ESCALATED_TO_DOCTOR: 'Chuyển Bác sĩ',
  DOCTOR_ORDER_ADDED: 'Bác sĩ gửi y lệnh',
  ORDER_COMPLETED: 'Hoàn tất y lệnh',
  RESOLVED: 'Đóng sự cố',
  NOTE_UPDATED: 'Cập nhật ghi chú'
};

function StatusBadge({ meta, className = '' }) {
  if (!meta) return null;
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${meta.bg} ${meta.text} ${meta.border} ${className}`}>
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span>{meta.label}</span>
    </span>
  );
}

// ============================================================================
// AUDIO ALARM HELPER (Web Audio API double-beep)
// ============================================================================
let sharedAudioCtx = null;
function playDoubleBeep() {
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume();
    }
    const now = sharedAudioCtx.currentTime;
    [880, 1046].forEach((freq, i) => {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.13);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.14);
    });
  } catch {
    // Browser autoplay policies may block without prior interaction
  }
}

// ============================================================================
// LIVE PRIVACY POSE CANVAS COMPONENT
// ============================================================================
function LiveCameraPanel({
  camera,
  stage1Status,
  poseMode,
  streamSeconds,
  canvasRef,
  onToggleOffline
}) {
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamErr, setWebcamErr] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fallProgressRef = useRef(0);
  const [clockText, setClockText] = useState(() => formatVNTime(new Date().toISOString()));

  useEffect(() => {
    const id = setInterval(() => setClockText(formatVNTime(new Date().toISOString())), 1000);
    return () => clearInterval(id);
  }, []);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setWebcamActive(false);
  }, []);

  useEffect(() => () => stopWebcam(), [stopWebcam]);

  const toggleWebcam = async () => {
    setWebcamErr('');
    if (webcamActive) {
      stopWebcam();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setWebcamErr('Trình duyệt không hỗ trợ webcam — giữ chế độ mô phỏng Canvas.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = s;
      setWebcamActive(true);
      if (videoRef.current) videoRef.current.srcObject = s;
    } catch {
      setWebcamErr('Không có quyền truy cập webcam — giữ chế độ Privacy Pose View.');
      setWebcamActive(false);
    }
  };

  useEffect(() => {
    if (webcamActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [webcamActive]);

  // 2D Privacy Pose Canvas animation loop
  useEffect(() => {
    let rafId;
    const draw = (ts) => {
      const canvas = canvasRef.current;
      if (canvas && !webcamActive) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        // Dark privacy backdrop
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#0F172A');
        grad.addColorStop(1, '#1E293B');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Perspective tile floor
        const floorY = h * 0.56;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fillRect(0, floorY, w, h - floorY);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        for (let x = -120; x <= w + 120; x += 64) {
          ctx.beginPath();
          ctx.moveTo(w / 2 + (x - w / 2) * 0.55, floorY);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = floorY; y <= h; y += 34) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Bed region (BED-01)
        ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 2;
        ctx.fillRect(56, h * 0.34, 232, 130);
        ctx.strokeRect(56, h * 0.34, 232, 130);
        // Pillow & blanket abstraction
        ctx.fillStyle = 'rgba(224, 242, 254, 0.2)';
        ctx.fillRect(68, h * 0.38, 52, 46);
        ctx.fillRect(132, h * 0.38, 144, 96);
        ctx.fillStyle = '#BAE6FD';
        ctx.font = '600 13px Inter, system-ui, sans-serif';
        ctx.fillText('BED-01 · Vùng giường', 68, h * 0.34 - 8);

        // Pose color matches stage1Status
        const poseColor =
          stage1Status === 'FALL_CONFIRMED' ? '#EF4444'
          : stage1Status === 'RF_CANDIDATE' || stage1Status === 'VERIFYING' ? '#F59E0B'
          : stage1Status === 'TIMEOUT' ? '#A78BFA'
          : '#22C55E';

        const t = ts / 1000;
        let pts;
        if (poseMode === 'FALL') {
          fallProgressRef.current = Math.min(1, fallProgressRef.current + 0.045);
          const p = fallProgressRef.current;
          const angle = p * (Math.PI / 2.08);
          const px = w * 0.56;
          const py = h * 0.82;
          const rot = (dx, dy) => [
            px + dx * Math.cos(angle) - dy * Math.sin(angle),
            py + dx * Math.sin(angle) + dy * Math.cos(angle)
          ];
          pts = {
            head: rot(0, -138),
            neck: rot(0, -110),
            shL: rot(-22, -104),
            shR: rot(22, -104),
            elL: rot(-34, -72),
            elR: rot(36, -70),
            hip: rot(0, -58),
            knL: rot(-14, -30),
            knR: rot(14, -30),
            anL: rot(-16, 0),
            anR: rot(16, 0)
          };
        } else if (poseMode === 'ADL') {
          fallProgressRef.current = 0;
          const bend = (Math.sin(t * 2.2) * 0.5 + 0.5) * 44;
          const cx = w * 0.58;
          const footY = h * 0.82;
          pts = {
            head: [cx + bend * 0.65, footY - 134 + bend],
            neck: [cx + bend * 0.45, footY - 108 + bend * 0.82],
            shL: [cx - 20 + bend * 0.4, footY - 102 + bend * 0.8],
            shR: [cx + 20 + bend * 0.4, footY - 102 + bend * 0.8],
            elL: [cx - 22 + bend * 0.6, footY - 68 + bend * 0.9],
            elR: [cx + 28 + bend * 0.75, footY - 66 + bend * 0.95],
            hip: [cx, footY - 58 + bend * 0.25],
            knL: [cx - 14, footY - 29],
            knR: [cx + 14, footY - 29],
            anL: [cx - 16, footY],
            anR: [cx + 16, footY]
          };
        } else {
          fallProgressRef.current = 0;
          const sway = Math.sin(t * 1.1) * 34;
          const bob = Math.abs(Math.sin(t * 2.2)) * 4;
          const cx = w * 0.58 + sway;
          const footY = h * 0.82;
          pts = {
            head: [cx, footY - 138 - bob],
            neck: [cx, footY - 110 - bob],
            shL: [cx - 20, footY - 104 - bob],
            shR: [cx + 20, footY - 104 - bob],
            elL: [cx - 28 + Math.sin(t * 2.2) * 8, footY - 72 - bob],
            elR: [cx + 28 - Math.sin(t * 2.2) * 8, footY - 72 - bob],
            hip: [cx, footY - 58 - bob],
            knL: [cx - 13 + Math.sin(t * 2.2) * 9, footY - 29],
            knR: [cx + 13 - Math.sin(t * 2.2) * 9, footY - 29],
            anL: [cx - 15 + Math.sin(t * 2.2) * 11, footY],
            anR: [cx + 15 - Math.sin(t * 2.2) * 11, footY]
          };
        }

        // Bounding box
        const all = Object.values(pts);
        const minX = Math.min(...all.map((p) => p[0])) - 22;
        const maxX = Math.max(...all.map((p) => p[0])) + 22;
        const minY = Math.min(...all.map((p) => p[1])) - 22;
        const maxY = Math.max(...all.map((p) => p[1])) + 14;

        ctx.strokeStyle = poseColor;
        ctx.lineWidth = 2.5;
        ctx.setLineDash(stage1Status === 'RF_CANDIDATE' || stage1Status === 'VERIFYING' ? [7, 5] : []);
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
        ctx.setLineDash([]);

        const sMeta = STAGE1_BADGE[stage1Status] || STAGE1_BADGE.NORMAL;
        ctx.font = '700 12px Inter, system-ui, sans-serif';
        const lblW = ctx.measureText(sMeta.label).width + 16;
        ctx.fillStyle = poseColor;
        ctx.fillRect(minX, Math.max(8, minY - 24), lblW, 22);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(sMeta.label, minX + 8, Math.max(23, minY - 9));

        // Skeleton bones
        const bones = [
          ['head', 'neck'], ['neck', 'shL'], ['neck', 'shR'],
          ['shL', 'elL'], ['shR', 'elR'],
          ['neck', 'hip'], ['hip', 'knL'], ['hip', 'knR'],
          ['knL', 'anL'], ['knR', 'anR']
        ];
        ctx.strokeStyle = poseColor;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        bones.forEach(([a, b]) => {
          ctx.beginPath();
          ctx.moveTo(pts[a][0], pts[a][1]);
          ctx.lineTo(pts[b][0], pts[b][1]);
          ctx.stroke();
        });
        all.forEach(([x, y], idx) => {
          ctx.beginPath();
          ctx.arc(x, y, idx === 0 ? 14 : 5, 0, Math.PI * 2);
          ctx.fillStyle = idx === 0 ? '#FFFFFF' : poseColor;
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = poseColor;
          ctx.stroke();
        });
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [stage1Status, poseMode, webcamActive, canvasRef]);

  const isOffline = camera.status === 'OFFLINE';
  const isReconnecting = camera.status === 'RECONNECTING';

  return (
    <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
      {/* Frame top bar */}
      <div className="px-4 py-2.5 bg-[#0F172A] text-white flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
          <Video className="w-4 h-4 text-sky-400" />
          <span>CAMERA LIVE · {camera.camera_code}</span>
          {webcamActive && (
            <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[11px] font-medium">Webcam thật</span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs tabular-nums text-slate-300">
          <span>Stream {formatStreamOffset(streamSeconds)}</span>
          <span className="font-semibold text-white">{clockText}</span>
        </div>
      </div>

      {/* Video canvas viewport — NEVER obstructed by alert panel */}
      <div className="relative aspect-video bg-[#0F172A] w-full overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${webcamActive ? 'block' : 'hidden'} ${isReconnecting ? 'opacity-45 blur-[1px]' : ''}`}
          style={{ filter: webcamActive ? 'grayscale(0.65) contrast(1.05)' : undefined }}
        />
        <canvas
          ref={canvasRef}
          width={800}
          height={450}
          className={`w-full h-full block ${webcamActive ? 'hidden' : ''} ${isReconnecting ? 'opacity-45 blur-[1px]' : ''}`}
        />

        {webcamActive && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-slate-900/75 text-slate-100 text-[11px] font-medium border border-white/15">
            Chế độ riêng tư (lớp phủ giảm chi tiết)
          </div>
        )}

        {isReconnecting && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/35 pointer-events-none">
            <div className="px-4 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] font-semibold text-sm flex items-center gap-2 shadow">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Đang kết nối lại camera… (cập nhật cuối: {formatVNTime(camera.last_heartbeat_at)})</span>
            </div>
          </div>
        )}

        {isOffline && (
          <div className="absolute inset-0 bg-slate-950/92 text-white flex flex-col items-center justify-center text-center px-6 gap-2.5">
            <VideoOff className="w-10 h-10 text-red-400" />
            <div className="text-base font-bold text-red-300">Mất kết nối camera ({camera.camera_code})</div>
            <div className="text-xs text-slate-300 max-w-md">
              Thời điểm mất tín hiệu: <span className="tabular-nums font-semibold text-white">{formatVNDateTime(camera.last_heartbeat_at)}</span>. Vui lòng kiểm tra trực tiếp người bệnh tại Phòng 01 · Giường 01.
            </div>
            <button
              onClick={onToggleOffline}
              className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử kết nối lại</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom caption bar */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-[#DCE4EC] flex items-center justify-between gap-2 flex-wrap text-xs text-[#475569]">
        <div className="flex items-center gap-2">
          <span className="font-medium">Privacy Pose View / luồng trực tiếp (không bị che)</span>
          {webcamErr && <span className="text-[#D97706] font-medium">· {webcamErr}</span>}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="tabular-nums">Cập nhật cuối: <strong className="text-[#0F172A]">{formatVNTime(camera.last_heartbeat_at)}</strong></span>
          <button
            type="button"
            onClick={toggleWebcam}
            className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-[#0F172A] font-medium transition"
          >
            {webcamActive ? 'Tắt webcam thật' : 'Bật webcam thật'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN APPLICATION
// ============================================================================
export default function App() {
  const [db, setDb] = useState(() => loadDB());
  const [session, setSession] = useState(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null; // { user_id, role }
    } catch {
      return null;
    }
  });

  // Route path state for clean RBAC testing (e.g. /login, /nurse/monitor, /doctor/cases)
  const [route, setRoute] = useState(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        return s.role === 'DOCTOR' ? '/doctor/cases' : '/nurse/monitor';
      }
    } catch {}
    return '/login';
  });

  // Login form state
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Live UI state
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [stage1Status, setStage1Status] = useState('NORMAL');
  const [poseMode, setPoseMode] = useState('NORMAL'); // NORMAL | ADL | FALL
  const [streamSeconds, setStreamSeconds] = useState(0);
  const [qaOpen, setQaOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Alerts filter & drawer
  const [alertFilter, setAlertFilter] = useState('ALL');
  const [alertSearch, setAlertSearch] = useState('');
  const [drawerIncidentId, setDrawerIncidentId] = useState(null);

  // False alarm modal
  const [falseAlarmTargetId, setFalseAlarmTargetId] = useState(null);
  const [falseAlarmReason, setFalseAlarmReason] = useState('');

  // Nurse inline note draft
  const [nurseNoteDraft, setNurseNoteDraft] = useState('');

  // Doctor selected case & form
  const [selectedDocCaseId, setSelectedDocCaseId] = useState(null);
  const [docQueueTab, setDocQueueTab] = useState('ESCALATED'); // ESCALATED | ALL_REVIEWED
  const [docAssessment, setDocAssessment] = useState('');
  const [docOrderContent, setDocOrderContent] = useState('');

  // Nurse order completion notes
  const [orderNotes, setOrderNotes] = useState({});

  const canvasRef = useRef(null);
  const simTimersRef = useRef([]);

  const addToast = useCallback((message, type = 'info') => {
    const id = uid('t');
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const clearSimTimers = useCallback(() => {
    simTimersRef.current.forEach((t) => clearTimeout(t));
    simTimersRef.current = [];
  }, []);

  useEffect(() => () => clearSimTimers(), [clearSimTimers]);

  // Persist DB & broadcast to other tabs via storage event
  const updateDB = useCallback((updater) => {
    setDb((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveDB(next);
      return next;
    });
  }, []);

  // Cross-tab realtime sync
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setDb(JSON.parse(e.newValue));
        } catch {}
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Camera heartbeat every 2 seconds while ONLINE
  useEffect(() => {
    const timer = setInterval(() => {
      setDb((prev) => {
        const cam = prev.cameras[0];
        if (!cam || cam.status !== 'ONLINE') return prev;
        setStreamSeconds((s) => s + 2);
        const nowIso = new Date().toISOString();
        const next = {
          ...prev,
          cameras: prev.cameras.map((c, idx) =>
            idx === 0 ? { ...c, last_heartbeat_at: nowIso, updated_at: nowIso } : c
          )
        };
        saveDB(next);
        return next;
      });
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  // Derived entities
  const currentUser = useMemo(
    () => (session ? db.users.find((u) => u.user_id === session.user_id) || null : null),
    [db.users, session]
  );
  const room = db.rooms[0];
  const bed = db.beds[0];
  const camera = db.cameras[0];
  const patient = db.patients[0];
  const primaryDoctor = db.users.find((u) => u.user_id === patient?.primary_doctor_id);
  const assignedNurse = db.users.find((u) => u.user_id === db.care_assignments[0]?.nurse_id);

  // Active open incident (most recent non-resolved / non-false-alarm)
  const activeIncident = useMemo(
    () => db.incidents.find((i) => !['RESOLVED', 'FALSE_ALARM'].includes(i.workflow_status)) || null,
    [db.incidents]
  );

  // Counts for sidebar badges
  const pendingCount = useMemo(
    () => db.incidents.filter((i) => i.workflow_status === 'PENDING').length,
    [db.incidents]
  );
  const escalatedCount = useMemo(
    () => db.incidents.filter((i) => i.workflow_status === 'ESCALATED').length,
    [db.incidents]
  );
  const openOrdersCount = useMemo(
    () => db.doctor_orders.filter((o) => ['ISSUED', 'IN_PROGRESS'].includes(o.status)).length,
    [db.doctor_orders]
  );

  // Sync nurse note draft when active incident changes
  useEffect(() => {
    if (activeIncident) {
      setNurseNoteDraft(activeIncident.nurse_note || '');
    } else {
      setNurseNoteDraft('');
    }
  }, [activeIncident?.incident_id]);

  // Helper to toggle sound & record MUTED_ALERT / UNMUTED_ALERT WITHOUT changing workflow_status
  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      const targetInc = activeIncident || db.incidents[0];
      if (targetInc && currentUser) {
        updateDB((old) => ({
          ...old,
          incident_audit_logs: [
            ...old.incident_audit_logs,
            {
              audit_id: uid('aud'),
              incident_id: targetInc.incident_id,
              actor_id: currentUser.user_id,
              actor_role_snapshot: currentUser.role,
              action: next ? 'UNMUTED_ALERT' : 'MUTED_ALERT',
              from_status: targetInc.workflow_status,
              to_status: targetInc.workflow_status, // unchanged!
              note: next
                ? 'Bật lại âm báo trên trạm trực.'
                : 'Tắt âm báo — KHÔNG tự xác nhận hay đóng sự cố.',
              metadata: {},
              created_at: new Date().toISOString()
            }
          ]
        }));
      }
      addToast(
        next ? 'Đã bật lại âm báo.' : 'Đã tắt âm báo (chỉ ghi log MUTED_ALERT, không xác nhận sự cố).',
        next ? 'success' : 'warning'
      );
      return next;
    });
  }, [activeIncident, currentUser, db.incidents, updateDB, addToast]);

  // Keyboard shortcuts: M (mute/unmute), Esc (close modal/drawer)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (e.key === 'Escape') {
        setDrawerIncidentId(null);
        setFalseAlarmTargetId(null);
      } else if (e.key.toLowerCase() === 'm' && session && !['input', 'textarea', 'select'].includes(tag)) {
        handleToggleSound();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, handleToggleSound]);

  // Capture canvas snapshot as dataURL
  const captureSnapshot = () => {
    const c = canvasRef.current;
    if (c) {
      try {
        return c.toDataURL('image/png');
      } catch {}
    }
    return generateSeedSnapshot(formatVNDateTime(new Date().toISOString()), true);
  };

  // ==========================================================================
  // AUTH ACTIONS
  // ==========================================================================
  const handleLogin = (e) => {
    e.preventDefault();
    setLoginError('');
    const uName = loginUser.trim();
    const user = db.users.find((u) => u.username === uName);
    if (!user) {
      setLoginError('Sai tên đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại.');
      return;
    }
    if (!user.is_active) {
      setLoginError('Tài khoản đang bị tạm khóa (is_active = false). Không thể đăng nhập.');
      return;
    }
    const expectedHash = `demo_hash$${user.username}$${loginPass}`;
    if (expectedHash !== user.password_hash) {
      setLoginError('Sai tên đăng nhập hoặc mật khẩu. Mật khẩu demo là: demo123');
      return;
    }
    const nextSession = { user_id: user.user_id, role: user.role };
    setSession(nextSession);
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setRoute(user.role === 'DOCTOR' ? '/doctor/cases' : '/nurse/monitor');
    setLoginPass('');
    addToast(`Đăng nhập thành công: ${user.full_name}`, 'success');
  };

  const quickFillUser = (username) => {
    setLoginUser(username);
    setLoginPass('demo123');
    setLoginError('');
  };

  const handleLogout = () => {
    clearSimTimers();
    setSession(null);
    localStorage.removeItem(SESSION_KEY);
    setRoute('/login');
    setDrawerIncidentId(null);
    setFalseAlarmTargetId(null);
  };

  const quickSwitchRole = (targetRole) => {
    const targetUser = db.users.find((u) => u.role === targetRole && u.is_active);
    if (!targetUser) return;
    const nextSession = { user_id: targetUser.user_id, role: targetUser.role };
    setSession(nextSession);
    localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setRoute(targetRole === 'DOCTOR' ? '/doctor/cases' : '/nurse/monitor');
    addToast(`Chuyển vai trò demo sang: ${targetUser.full_name}`, 'info');
  };

  // ==========================================================================
  // INCIDENT CREATION & AI SIMULATION (QA Acceptance Strip)
  // ==========================================================================
  const createIncidentWithIdempotency = (eventKey, candidateId, gateReason, stage2ShouldTimeout = false) => {
    const dup = db.incidents.find((i) => i.event_key === eventKey);
    if (dup) {
      updateDB((old) => ({
        ...old,
        ai_pipeline_logs: [
          ...old.ai_pipeline_logs,
          {
            log_id: uid('log'),
            camera_id: camera.camera_id,
            incident_id: dup.incident_id,
            source: 'BACKEND',
            event_status: 'WARNING',
            event_code: 'DUPLICATE_EVENT',
            message: `Blocked duplicate event_key=${eventKey}`,
            latency_ms: 1,
            raw_payload: { event_key: eventKey },
            created_at: new Date().toISOString()
          }
        ]
      }));
      addToast('Đã chặn sự kiện trùng lặp (giữ nguyên incident cũ)', 'warning');
      return;
    }

    const incId = uid('inc');
    const nowIso = new Date().toISOString();
    const snap = captureSnapshot();

    const newInc = {
      incident_id: incId,
      event_key: eventKey,
      candidate_id: candidateId,
      camera_id: camera.camera_id,
      room_id: room.room_id,
      bed_id: bed.bed_id,
      patient_id: patient.patient_id,
      detected_at: nowIso,
      stream_timestamp_ms: streamSeconds * 1000,
      stage1_status: 'FALL_CONFIRMED',
      rf_score: null,
      gate_reason: gateReason,
      stage2_status: 'PENDING_ANALYSIS',
      surface_label: null,
      surface_confidence: null,
      surface_updated_at: null,
      snapshot_path: snap,
      priority_level: 'HIGH',
      workflow_status: 'PENDING',
      nurse_verified_fall: null,
      false_alarm_reason: null,
      nurse_note: '',
      acknowledged_by: null,
      acknowledged_at: null,
      verified_by: null,
      verified_at: null,
      escalated_to_doctor_id: null,
      escalated_at: null,
      resolved_by: null,
      resolved_at: null,
      model_version_info: { stage1: 'yolov8n-pose+rf-live', stage2: 'florence2-surface-ft' },
      created_at: nowIso,
      updated_at: nowIso
    };

    updateDB((old) => ({
      ...old,
      incidents: [newInc, ...old.incidents],
      incident_audit_logs: [
        ...old.incident_audit_logs,
        {
          audit_id: uid('aud'),
          incident_id: incId,
          actor_id: null,
          actor_role_snapshot: 'SYSTEM',
          action: 'INCIDENT_CREATED',
          from_status: null,
          to_status: 'PENDING',
          note: 'Stage 1 xác nhận nghi ngờ té ngã — gọi Stage 2 phân tích bề mặt.',
          metadata: {},
          created_at: nowIso
        }
      ],
      ai_pipeline_logs: [
        ...old.ai_pipeline_logs,
        {
          log_id: uid('log'),
          camera_id: camera.camera_id,
          incident_id: incId,
          source: 'STAGE1_AI',
          event_status: 'INFO',
          event_code: 'STAGE1_CONFIRMED',
          message: 'Created new incident',
          latency_ms: 48,
          raw_payload: { candidate_id: candidateId },
          created_at: nowIso
        }
      ]
    }));

    setStage1Status('FALL_CONFIRMED');
    if (soundEnabled) playDoubleBeep();
    addToast('Cảnh báo: AI xác nhận ngã tại Phòng 01 · Giường 01 — Đang phân tích bề mặt...', 'danger');

    // Stage 2 async update INTO THE SAME incident_id
    const delay = stage2ShouldTimeout ? 3000 : 3500;
    const t2 = setTimeout(() => {
      const doneIso = new Date().toISOString();
      updateDB((old) => ({
        ...old,
        incidents: old.incidents.map((item) =>
          item.incident_id !== incId
            ? item
            : stage2ShouldTimeout
              ? {
                  ...item,
                  stage2_status: 'TIMEOUT',
                  surface_label: null,
                  surface_confidence: null,
                  surface_updated_at: doneIso,
                  updated_at: doneIso
                }
              : {
                  ...item,
                  stage2_status: 'COMPLETED',
                  surface_label: 'Sàn gạch (Tile)',
                  surface_confidence: null,
                  surface_updated_at: doneIso,
                  updated_at: doneIso
                }
        ),
        incident_audit_logs: [
          ...old.incident_audit_logs,
          {
            audit_id: uid('aud'),
            incident_id: incId,
            actor_id: null,
            actor_role_snapshot: 'SYSTEM',
            action: 'STAGE2_UPDATED',
            from_status: 'PENDING',
            to_status: 'PENDING',
            note: stage2ShouldTimeout
              ? 'Stage 2 quá hạn phản hồi — Chưa xác định bề mặt.'
              : 'Stage 2 cập nhật bề mặt: Sàn gạch (Tile).',
            metadata: {},
            created_at: doneIso
          }
        ],
        ai_pipeline_logs: stage2ShouldTimeout
          ? [
              ...old.ai_pipeline_logs,
              {
                log_id: uid('log'),
                camera_id: camera.camera_id,
                incident_id: incId,
                source: 'STAGE2_AI',
                event_status: 'TIMEOUT',
                event_code: 'STAGE2_TIMEOUT',
                message: 'Florence-2 timeout after 3000ms',
                latency_ms: 3000,
                raw_payload: { timeout_ms: 3000 },
                created_at: doneIso
              }
            ]
          : old.ai_pipeline_logs
      }));
      addToast(
        stage2ShouldTimeout
          ? 'Stage 2 timeout: Chưa xác định bề mặt (Điều dưỡng vẫn xử lý bình thường).'
          : 'Stage 2 hoàn tất: đã cập nhật "Sàn gạch (Tile)" vào cùng sự cố.',
        stage2ShouldTimeout ? 'warning' : 'info'
      );
    }, delay);
    simTimersRef.current.push(t2);
  };

  const simFall = (stage2Timeout = false) => {
    if (camera.status !== 'ONLINE') {
      addToast('Camera đang mất kết nối — hãy kết nối lại trước khi mô phỏng ngã.', 'warning');
      return;
    }
    clearSimTimers();
    setPoseMode('FALL');
    setStage1Status('RF_CANDIDATE');
    addToast('Stage 1: Phát hiện ứng viên nghi ngờ (RF Candidate)…', 'warning');

    simTimersRef.current.push(
      setTimeout(() => {
        setStage1Status('VERIFYING');
      }, 1500)
    );

    simTimersRef.current.push(
      setTimeout(() => {
        const candId = `cand-${Date.now().toString().slice(-6)}`;
        createIncidentWithIdempotency(
          `${camera.camera_code}::${candId}`,
          candId,
          'Bất động sau hạ thấp trọng tâm đột ngột trong vùng giường',
          stage2Timeout
        );
      }, 3000)
    );
  };

  const simDuplicateEvent = () => {
    const latest = db.incidents[0];
    if (!latest) return;
    createIncidentWithIdempotency(latest.event_key, latest.candidate_id, latest.gate_reason, false);
  };

  const simADL = () => {
    if (camera.status !== 'ONLINE') return;
    clearSimTimers();
    setPoseMode('ADL');
    setStage1Status('RF_CANDIDATE');
    addToast('Sinh hoạt bình thường (ADL): tạm lên Nghi ngờ…', 'warning');
    simTimersRef.current.push(
      setTimeout(() => {
        setStage1Status('NORMAL');
        setPoseMode('NORMAL');
        addToast('ADL: Đã trở về Đang giám sát, không tạo sự cố.', 'success');
      }, 2200)
    );
  };

  const simToggleCamera = () => {
    clearSimTimers();
    const nowIso = new Date().toISOString();
    if (camera.status === 'ONLINE') {
      updateDB((old) => ({
        ...old,
        cameras: old.cameras.map((c, idx) => (idx === 0 ? { ...c, status: 'OFFLINE', updated_at: nowIso } : c)),
        ai_pipeline_logs: [
          ...old.ai_pipeline_logs,
          {
            log_id: uid('log'),
            camera_id: camera.camera_id,
            incident_id: null,
            source: 'CAMERA',
            event_status: 'ERROR',
            event_code: 'CAM_DISCONNECTED',
            message: 'Stream disconnected',
            latency_ms: 0,
            raw_payload: {},
            created_at: nowIso
          }
        ]
      }));
      addToast('Camera chuyển sang OFFLINE (Mất kết nối).', 'danger');
    } else {
      updateDB((old) => ({
        ...old,
        cameras: old.cameras.map((c, idx) => (idx === 0 ? { ...c, status: 'RECONNECTING', updated_at: nowIso } : c))
      }));
      addToast('Đang kết nối lại camera…', 'warning');
      simTimersRef.current.push(
        setTimeout(() => {
          const recIso = new Date().toISOString();
          updateDB((old) => ({
            ...old,
            cameras: old.cameras.map((c, idx) =>
              idx === 0 ? { ...c, status: 'ONLINE', last_heartbeat_at: recIso, updated_at: recIso } : c
            ),
            ai_pipeline_logs: [
              ...old.ai_pipeline_logs,
              {
                log_id: uid('log'),
                camera_id: camera.camera_id,
                incident_id: null,
                source: 'CAMERA',
                event_status: 'INFO',
                event_code: 'CAM_RECONNECTED',
                message: 'Stream reconnected',
                latency_ms: 120,
                raw_payload: {},
                created_at: recIso
              }
            ]
          }));
          addToast('Camera đã kết nối lại (ONLINE · LIVE).', 'success');
        }, 1800)
      );
    }
  };

  const simStage1Timeout = () => {
    clearSimTimers();
    const nowIso = new Date().toISOString();
    setStage1Status('TIMEOUT');
    updateDB((old) => ({
      ...old,
      ai_pipeline_logs: [
        ...old.ai_pipeline_logs,
        {
          log_id: uid('log'),
          camera_id: camera.camera_id,
          incident_id: null,
          source: 'STAGE1_AI',
          event_status: 'TIMEOUT',
          event_code: 'STAGE1_TIMEOUT',
          message: 'No inference response',
          latency_ms: 5000,
          raw_payload: {},
          created_at: nowIso
        }
      ]
    }));
    addToast('Cảnh báo AI tạm gián đoạn (Stage 1 Timeout). Vui lòng quan sát trực tiếp.', 'warning');
  };

  const handleResetDemo = () => {
    clearSimTimers();
    const seed = createSeedDB();
    setDb(seed);
    saveDB(seed);
    setStage1Status('NORMAL');
    setPoseMode('NORMAL');
    setStreamSeconds(0);
    setDrawerIncidentId(null);
    setFalseAlarmTargetId(null);
    addToast('Đã đặt lại dữ liệu demo về trạng thái seed ban đầu.', 'success');
  };

  // ==========================================================================
  // NURSE & DOCTOR WORKFLOW MUTATIONS
  // ==========================================================================
  const nurseAcknowledge = (incId) => {
    if (!currentUser || currentUser.role !== 'NURSE') return;
    const nowIso = new Date().toISOString();
    updateDB((old) => {
      const target = old.incidents.find((i) => i.incident_id === incId);
      if (!target || target.workflow_status !== 'PENDING') return old;
      return {
        ...old,
        incidents: old.incidents.map((i) =>
          i.incident_id === incId
            ? {
                ...i,
                workflow_status: 'ACKNOWLEDGED',
                nurse_note: nurseNoteDraft.trim() || i.nurse_note,
                acknowledged_by: currentUser.user_id,
                acknowledged_at: nowIso,
                updated_at: nowIso
              }
            : i
        ),
        incident_audit_logs: [
          ...old.incident_audit_logs,
          {
            audit_id: uid('aud'),
            incident_id: incId,
            actor_id: currentUser.user_id,
            actor_role_snapshot: 'NURSE',
            action: 'ACKNOWLEDGED',
            from_status: 'PENDING',
            to_status: 'ACKNOWLEDGED',
            note: 'Điều dưỡng đã tiếp nhận cảnh báo.',
            metadata: {},
            created_at: nowIso
          }
        ]
      };
    });
    addToast('Đã tiếp nhận cảnh báo.', 'success');
  };

  const nurseConfirmFall = (incId) => {
    if (!currentUser || currentUser.role !== 'NURSE') return;
    const nowIso = new Date().toISOString();
    updateDB((old) => {
      const target = old.incidents.find((i) => i.incident_id === incId);
      if (!target) return old;
      return {
        ...old,
        incidents: old.incidents.map((i) =>
          i.incident_id === incId
            ? {
                ...i,
                nurse_verified_fall: true,
                nurse_note: nurseNoteDraft.trim() || i.nurse_note,
                verified_by: currentUser.user_id,
                verified_at: nowIso,
                workflow_status: i.workflow_status === 'PENDING' ? 'ACKNOWLEDGED' : i.workflow_status,
                acknowledged_by: i.acknowledged_by || currentUser.user_id,
                acknowledged_at: i.acknowledged_at || nowIso,
                updated_at: nowIso
              }
            : i
        ),
        incident_audit_logs: [
          ...old.incident_audit_logs,
          {
            audit_id: uid('aud'),
            incident_id: incId,
            actor_id: currentUser.user_id,
            actor_role_snapshot: 'NURSE',
            action: 'CONFIRMED_FALL',
            from_status: target.workflow_status,
            to_status: target.workflow_status === 'PENDING' ? 'ACKNOWLEDGED' : target.workflow_status,
            note: nurseNoteDraft.trim() || 'Đã xác nhận ngã thực tế tại giường.',
            metadata: {},
            created_at: nowIso
          }
        ]
      };
    });
    addToast('Đã lưu xác nhận ngã thực tế.', 'warning');
  };

  const submitFalseAlarm = () => {
    if (!currentUser || currentUser.role !== 'NURSE') return;
    const reason = falseAlarmReason.trim();
    if (!reason) return;
    const nowIso = new Date().toISOString();
    const targetId = falseAlarmTargetId;
    updateDB((old) => {
      const target = old.incidents.find((i) => i.incident_id === targetId);
      if (!target) return old;
      return {
        ...old,
        incidents: old.incidents.map((i) =>
          i.incident_id === targetId
            ? {
                ...i,
                workflow_status: 'FALSE_ALARM',
                nurse_verified_fall: false,
                false_alarm_reason: reason,
                nurse_note: nurseNoteDraft.trim() || i.nurse_note,
                verified_by: currentUser.user_id,
                verified_at: nowIso,
                resolved_by: currentUser.user_id,
                resolved_at: nowIso,
                updated_at: nowIso
              }
            : i
        ),
        incident_audit_logs: [
          ...old.incident_audit_logs,
          {
            audit_id: uid('aud'),
            incident_id: targetId,
            actor_id: currentUser.user_id,
            actor_role_snapshot: 'NURSE',
            action: 'MARKED_FALSE_ALARM',
            from_status: target.workflow_status,
            to_status: 'FALSE_ALARM',
            note: `Lý do: ${reason}`,
            metadata: {},
            created_at: nowIso
          }
        ]
      };
    });
    setFalseAlarmTargetId(null);
    setFalseAlarmReason('');
    setStage1Status('NORMAL');
    setPoseMode('NORMAL');
    addToast('Đã đánh dấu báo nhầm và lưu lý do.', 'info');
  };

  const nurseEscalate = (incId) => {
    if (!currentUser || currentUser.role !== 'NURSE') return;
    const nowIso = new Date().toISOString();
    updateDB((old) => {
      const target = old.incidents.find((i) => i.incident_id === incId);
      if (!target) return old;
      return {
        ...old,
        incidents: old.incidents.map((i) =>
          i.incident_id === incId
            ? {
                ...i,
                workflow_status: 'ESCALATED',
                nurse_verified_fall: i.nurse_verified_fall === null ? true : i.nurse_verified_fall,
                nurse_note: nurseNoteDraft.trim() || i.nurse_note,
                acknowledged_by: i.acknowledged_by || currentUser.user_id,
                acknowledged_at: i.acknowledged_at || nowIso,
                escalated_to_doctor_id: primaryDoctor?.user_id || 'u-doc-01',
                escalated_at: nowIso,
                updated_at: nowIso
              }
            : i
        ),
        incident_audit_logs: [
          ...old.incident_audit_logs,
          {
            audit_id: uid('aud'),
            incident_id: incId,
            actor_id: currentUser.user_id,
            actor_role_snapshot: 'NURSE',
            action: 'ESCALATED_TO_DOCTOR',
            from_status: target.workflow_status,
            to_status: 'ESCALATED',
            note: nurseNoteDraft.trim() || `Đã chuyển ${primaryDoctor?.full_name || 'Bác sĩ'} đánh giá.`,
            metadata: {},
            created_at: nowIso
          }
        ]
      };
    });
    addToast(`Đã chuyển ca sang hàng đợi ${primaryDoctor?.full_name || 'Bác sĩ'}.`, 'warning');
  };

  const doctorSubmitOrder = (incId) => {
    if (!currentUser || currentUser.role !== 'DOCTOR') return;
    const content = docOrderContent.trim();
    if (!content) {
      addToast('Vui lòng nhập nội dung y lệnh bắt buộc.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    const newOrderId = uid('ord');
    updateDB((old) => {
      const target = old.incidents.find((i) => i.incident_id === incId);
      if (!target) return old;
      return {
        ...old,
        doctor_orders: [
          {
            order_id: newOrderId,
            incident_id: incId,
            patient_id: target.patient_id,
            doctor_id: currentUser.user_id,
            assessment_note: docAssessment.trim() || null,
            order_content: content,
            status: 'ISSUED',
            executed_by_nurse_id: null,
            executed_at: null,
            execution_note: null,
            created_at: nowIso,
            updated_at: nowIso
          },
          ...old.doctor_orders
        ],
        incidents: old.incidents.map((i) =>
          i.incident_id === incId ? { ...i, workflow_status: 'ORDER_ISSUED', updated_at: nowIso } : i
        ),
        incident_audit_logs: [
          ...old.incident_audit_logs,
          {
            audit_id: uid('aud'),
            incident_id: incId,
            actor_id: currentUser.user_id,
            actor_role_snapshot: 'DOCTOR',
            action: 'DOCTOR_ORDER_ADDED',
            from_status: target.workflow_status,
            to_status: 'ORDER_ISSUED',
            note: `Bác sĩ ban hành y lệnh: ${content}`,
            metadata: { order_id: newOrderId },
            created_at: nowIso
          }
        ]
      };
    });
    setDocAssessment('');
    setDocOrderContent('');
    addToast('Đã gửi đánh giá & y lệnh về cho Điều dưỡng.', 'success');
  };

  const doctorCancelOrder = (orderId) => {
    if (!currentUser || currentUser.role !== 'DOCTOR') return;
    const nowIso = new Date().toISOString();
    updateDB((old) => ({
      ...old,
      doctor_orders: old.doctor_orders.map((o) =>
        o.order_id === orderId ? { ...o, status: 'CANCELLED', updated_at: nowIso } : o
      )
    }));
    addToast('Đã hủy y lệnh.', 'info');
  };

  const nurseStartOrder = (orderId) => {
    if (!currentUser || currentUser.role !== 'NURSE') return;
    const nowIso = new Date().toISOString();
    updateDB((old) => ({
      ...old,
      doctor_orders: old.doctor_orders.map((o) =>
        o.order_id === orderId ? { ...o, status: 'IN_PROGRESS', updated_at: nowIso } : o
      )
    }));
    addToast('Đã chuyển y lệnh sang trạng thái Đang thực hiện.', 'info');
  };

  const nurseCompleteOrderAndResolve = (order) => {
    if (!currentUser || currentUser.role !== 'NURSE') return;
    const nowIso = new Date().toISOString();
    const note = (orderNotes[order.order_id] || '').trim() || 'Đã hoàn tất thực hiện theo y lệnh bác sĩ.';
    updateDB((old) => ({
      ...old,
      doctor_orders: old.doctor_orders.map((o) =>
        o.order_id === order.order_id
          ? {
              ...o,
              status: 'COMPLETED',
              executed_by_nurse_id: currentUser.user_id,
              executed_at: nowIso,
              execution_note: note,
              updated_at: nowIso
            }
          : o
      ),
      incidents: old.incidents.map((i) =>
        i.incident_id === order.incident_id
          ? {
              ...i,
              workflow_status: 'RESOLVED',
              resolved_by: currentUser.user_id,
              resolved_at: nowIso,
              updated_at: nowIso
            }
          : i
      ),
      incident_audit_logs: [
        ...old.incident_audit_logs,
        {
          audit_id: uid('aud'),
          incident_id: order.incident_id,
          actor_id: currentUser.user_id,
          actor_role_snapshot: 'NURSE',
          action: 'ORDER_COMPLETED',
          from_status: 'ORDER_ISSUED',
          to_status: 'ORDER_ISSUED',
          note,
          metadata: { order_id: order.order_id },
          created_at: nowIso
        },
        {
          audit_id: uid('aud'),
          incident_id: order.incident_id,
          actor_id: currentUser.user_id,
          actor_role_snapshot: 'NURSE',
          action: 'RESOLVED',
          from_status: 'ORDER_ISSUED',
          to_status: 'RESOLVED',
          note: 'Đã đóng sự cố sau khi hoàn tất y lệnh.',
          metadata: {},
          created_at: nowIso
        }
      ]
    }));
    setStage1Status('NORMAL');
    setPoseMode('NORMAL');
    addToast('Đã hoàn tất y lệnh và đóng sự cố.', 'success');
  };

  // ==========================================================================
  // RENDER: LOGIN SCREEN (/login)
  // ==========================================================================
  if (!session || !currentUser || route === '/login') {
    return (
      <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4" style={{ fontFamily: "'Inter', 'Be Vietnam Pro', system-ui, sans-serif" }}>
        <div className="w-full max-w-4xl bg-white border border-[#DCE4EC] rounded-2xl shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left Panel (Teal Soft) */}
          <div className="md:col-span-5 bg-[#ECFEFF] border-b md:border-b-0 md:border-r border-[#CFFAFE] p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0E7490] text-white flex items-center justify-center shadow-sm">
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-[#0F172A] leading-tight">AAL Telecare</h1>
                  <p className="text-xs font-medium text-[#0E7490]">Stage 3 MVP · Camera trực tiếp</p>
                </div>
              </div>

              <div className="mt-5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F5F9] border border-[#CBD5E1] text-[#475569] text-xs font-semibold">
                <Info className="w-3.5 h-3.5" />
                <span>Dữ liệu demo</span>
              </div>

              <ul className="mt-6 space-y-3 text-sm text-[#0F172A]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0E7490] mt-0.5 shrink-0" />
                  <span>1 phòng · 1 giường · 1 bệnh nhân</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0E7490] mt-0.5 shrink-0" />
                  <span>Vai trò: Điều dưỡng &amp; Bác sĩ</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0E7490] mt-0.5 shrink-0" />
                  <span>Luồng AI hỗ trợ cảnh báo, không chẩn đoán</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 pt-4 border-t border-[#BAE6FD] text-xs text-[#475569]">
              Phiên nội bộ · Bảo mật theo phân quyền RBAC
            </div>
          </div>

          {/* Right Panel: Form */}
          <div className="md:col-span-7 p-8">
            <h2 className="text-2xl font-bold text-[#0F172A]">Đăng nhập hệ thống</h2>
            <p className="text-sm text-[#475569] mt-1">Xác thực bằng tài khoản trong bảng <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">users</span></p>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-[#0F172A] mb-1.5">
                  Tên đăng nhập (<span className="font-mono text-xs">users.username</span>)
                </label>
                <input
                  type="text"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  placeholder="Ví dụ: dd.thao hoặc bs.minh"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#DCE4EC] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20 outline-none text-sm"
                  autoComplete="username"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#0F172A] mb-1.5">Mật khẩu</label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#DCE4EC] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20 outline-none text-sm"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                    aria-label="Hiện/ẩn mật khẩu"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-medium flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm"
              >
                <span>Đăng nhập</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Quick-fill demo cards */}
            <div className="mt-6 pt-5 border-t border-[#DCE4EC]">
              <div className="text-xs font-semibold text-[#475569] mb-2.5">Điền nhanh tài khoản demo (mật khẩu: <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">demo123</code>)</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => quickFillUser('dd.thao')}
                  className="p-2.5 rounded-xl border border-[#DCE4EC] hover:border-[#0E7490] hover:bg-[#ECFEFF]/50 text-left transition"
                >
                  <div className="text-xs font-bold text-[#0F172A]">dd.thao</div>
                  <div className="text-[11px] text-[#0E7490] font-medium">Điều dưỡng</div>
                </button>
                <button
                  type="button"
                  onClick={() => quickFillUser('bs.minh')}
                  className="p-2.5 rounded-xl border border-[#DCE4EC] hover:border-[#0E7490] hover:bg-[#ECFEFF]/50 text-left transition"
                >
                  <div className="text-xs font-bold text-[#0F172A]">bs.minh</div>
                  <div className="text-[11px] text-[#16A34A] font-medium">Bác sĩ</div>
                </button>
                <button
                  type="button"
                  onClick={() => quickFillUser('dd.khoa')}
                  className="p-2.5 rounded-xl border border-[#DCE4EC] hover:border-[#DC2626] hover:bg-[#FEF2F2]/50 text-left transition"
                >
                  <div className="text-xs font-bold text-[#0F172A]">dd.khoa</div>
                  <div className="text-[11px] text-[#DC2626] font-medium">Test khóa TK</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // RBAC ROUTE GUARD (403 Forbidden)
  // ==========================================================================
  const isNurse = currentUser.role === 'NURSE';
  const isForbidden =
    (isNurse && route.startsWith('/doctor/')) || (!isNurse && route.startsWith('/nurse/'));

  const nurseMenus = [
    { path: '/nurse/overview', label: 'Tổng quan phòng', Icon: Home },
    { path: '/nurse/monitor', label: 'Giám sát bệnh nhân', Icon: Video, badge: pendingCount || null },
    { path: '/nurse/alerts', label: 'Trung tâm cảnh báo', Icon: Bell, badge: pendingCount || null },
    { path: '/nurse/patients/PT-001', label: 'Hồ sơ bệnh nhân', Icon: User },
    { path: '/nurse/history', label: 'Sự cố / Lịch sử', Icon: History },
    { path: '/nurse/orders', label: 'Y lệnh', Icon: FileText, badge: openOrdersCount || null, badgeTeal: true }
  ];

  const doctorMenus = [
    { path: '/doctor/overview', label: 'Tổng quan ca được chuyển', Icon: Home },
    { path: '/doctor/cases', label: 'Ca cần đánh giá', Icon: Stethoscope, badge: escalatedCount || null },
    { path: '/doctor/patients/PT-001', label: 'Hồ sơ liên quan', Icon: User },
    { path: '/doctor/orders', label: 'Y lệnh / Ghi chú', Icon: FileText },
    { path: '/doctor/history', label: 'Lịch sử sự cố', Icon: History }
  ];

  const menus = isNurse ? nurseMenus : doctorMenus;

  const getUserName = (userId) => {
    if (!userId) return 'Hệ thống AI';
    return db.users.find((u) => u.user_id === userId)?.full_name || 'Nhân viên';
  };

  // Filtered alerts for Nurse Alert Center
  const filteredAlerts = db.incidents.filter((i) => {
    const matchStatus = alertFilter === 'ALL' || i.workflow_status === alertFilter;
    const q = alertSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      i.incident_id.toLowerCase().includes(q) ||
      (i.surface_label || '').toLowerCase().includes(q) ||
      (i.false_alarm_reason || '').toLowerCase().includes(q);
    return matchStatus && matchQ;
  });

  // Drawer incident
  const drawerInc = drawerIncidentId ? db.incidents.find((i) => i.incident_id === drawerIncidentId) : null;
  const drawerAudits = drawerInc
    ? db.incident_audit_logs.filter((a) => a.incident_id === drawerInc.incident_id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    : [];

  // Doctor queue
  const docCasesList = db.incidents.filter((i) =>
    docQueueTab === 'ESCALATED' ? i.workflow_status === 'ESCALATED' : ['ORDER_ISSUED', 'RESOLVED'].includes(i.workflow_status)
  );
  const currentDocCase =
    docCasesList.find((i) => i.incident_id === selectedDocCaseId) || docCasesList[0] || null;

  // Timeline nodes for Nurse Monitor bottom bar
  const monitorTimelineInc = activeIncident || db.incidents[0];
  const monitorTimelineLogs = monitorTimelineInc
    ? db.incident_audit_logs
        .filter((a) => a.incident_id === monitorTimelineInc.incident_id)
        .slice(-6)
    : [];

  // Camera status badge meta
  const camBadgeMeta =
    camera.status === 'ONLINE'
      ? { label: 'LIVE', bg: 'bg-[#F0FDF4]', text: 'text-[#16A34A]', border: 'border-[#BBF7D0]', Icon: Activity }
      : camera.status === 'RECONNECTING'
        ? { label: 'Đang kết nối lại', bg: 'bg-[#FFFBEB]', text: 'text-[#D97706]', border: 'border-[#FDE68A]', Icon: RefreshCw }
        : { label: 'Mất kết nối camera', bg: 'bg-[#FEF2F2]', text: 'text-[#DC2626]', border: 'border-[#FECACA]', Icon: VideoOff };

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#0F172A] flex flex-col lg:flex-row" style={{ fontFamily: "'Inter', 'Be Vietnam Pro', system-ui, sans-serif" }}>
      {/* SIDEBAR */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#DCE4EC] flex flex-col shrink-0">
        <div className="p-4 border-b border-[#DCE4EC]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0E7490] text-white flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm text-[#0F172A] truncate">AAL Telecare</div>
              <div className="text-[11px] font-semibold text-[#0E7490]">{isNurse ? 'ĐIỀU DƯỠNG' : 'BÁC SĨ'}</div>
            </div>
          </div>
        </div>

        <nav className="p-2.5 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible flex-1">
          {menus.map((m) => {
            const active = route === m.path;
            const Icon = m.Icon;
            return (
              <button
                key={m.path}
                onClick={() => setRoute(m.path)}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition shrink-0 ${
                  active
                    ? 'bg-[#0E7490] text-white shadow-sm'
                    : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{m.label}</span>
                </span>
                {m.badge ? (
                  <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${active ? 'bg-white text-[#0E7490]' : m.badgeTeal ? 'bg-[#0E7490] text-white' : 'bg-[#DC2626] text-white'}`}>
                    {m.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block p-3.5 border-t border-[#DCE4EC] bg-slate-50/70">
          <div className="text-xs font-bold text-[#0F172A] truncate">{currentUser.full_name}</div>
          <div className="text-[11px] text-[#64748B] truncate">{currentUser.username} · Máy lẻ {currentUser.internal_ext}</div>
          <button
            onClick={handleLogout}
            className="mt-2.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626] text-xs font-semibold transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOP HEADER */}
        <header className="bg-white border-b border-[#DCE4EC] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 flex-wrap sticky top-0 z-20">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#0F172A] truncate">
              {room.room_name} · {bed.bed_label} · {patient.patient_code}
            </div>
            <div className="text-xs text-[#475569] truncate">
              {patient.full_name} (78t) · Nguy cơ ngã: <strong className="text-[#DC2626]">Cao</strong> · {room.building} · {room.floor} · {room.department}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge meta={camBadgeMeta} />
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
              <Info className="w-3 h-3" />
              Dữ liệu demo
            </span>
            <button
              onClick={handleToggleSound}
              title="Phím tắt: M"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                soundEnabled
                  ? 'bg-white border-[#DCE4EC] text-[#0F172A] hover:bg-slate-50'
                  : 'bg-[#F1F5F9] border-[#CBD5E1] text-[#64748B]'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#0E7490]" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{soundEnabled ? 'Âm báo: BẬT' : 'Âm báo: TẮT'}</span>
            </button>
            <button
              onClick={handleLogout}
              className="lg:hidden px-2.5 py-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold"
            >
              Đăng xuất
            </button>
          </div>
        </header>

        {/* WORKSPACE BODY */}
        <main className="flex-1 p-4 sm:p-5 pb-20 max-w-[1440px] w-full mx-auto">
          {isForbidden ? (
            <div className="max-w-lg mx-auto mt-12 bg-white border border-[#FECACA] rounded-2xl p-8 text-center shadow-sm">
              <div className="w-12 h-12 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mx-auto mb-4">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-[#0F172A]">403 Forbidden</h2>
              <p className="text-sm text-[#475569] mt-2">
                Không có quyền truy cập vai trò này. Tài khoản <strong>{currentUser.full_name}</strong> ({currentUser.role}) không được phép mở route <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">{route}</code>.
              </p>
              <button
                onClick={() => setRoute(isNurse ? '/nurse/monitor' : '/doctor/cases')}
                className="mt-5 px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-sm font-semibold transition"
              >
                Quay về màn hình chính
              </button>
            </div>
          ) : (
            <>
              {/* ================ NURSE: OVERVIEW ================ */}
              {route === '/nurse/overview' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                      <div className="text-xs font-semibold text-[#64748B]">Cảnh báo chờ xử lý</div>
                      <div className={`text-3xl font-bold mt-1 tabular-nums ${pendingCount > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>{pendingCount}</div>
                      <div className="text-xs text-[#475569] mt-1">Đang chờ Điều dưỡng xác minh</div>
                    </div>
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                      <div className="text-xs font-semibold text-[#64748B]">Y lệnh mới / đang làm</div>
                      <div className="text-3xl font-bold mt-1 tabular-nums text-[#0E7490]">{openOrdersCount}</div>
                      <div className="text-xs text-[#475569] mt-1">Cần cập nhật thực hiện</div>
                    </div>
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                      <div className="text-xs font-semibold text-[#64748B]">Tổng sự cố đã lưu</div>
                      <div className="text-3xl font-bold mt-1 tabular-nums text-[#0F172A]">{db.incidents.length}</div>
                      <div className="text-xs text-[#475569] mt-1">Lưu bền vững trên trình duyệt</div>
                    </div>
                  </div>

                  <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <BedDouble className="w-5 h-5 text-[#0E7490]" />
                        <h3 className="text-base font-bold text-[#0F172A]">{room.room_name} · {bed.bed_label} (Đang có bệnh nhân)</h3>
                        <StatusBadge meta={camBadgeMeta} />
                      </div>
                      <p className="text-sm text-[#475569]">{room.building} · {room.floor} · {room.department} · Camera: <strong>{camera.camera_code}</strong></p>
                      <p className="text-xs text-[#64748B] tabular-nums">Cập nhật heartbeat cuối: {formatVNDateTime(camera.last_heartbeat_at)}</p>
                    </div>
                    <button
                      onClick={() => setRoute('/nurse/monitor')}
                      className="px-4 py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
                    >
                      <span>Mở Giám sát bệnh nhân</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* ================ NURSE: MONITOR (DEFAULT) ================ */}
              {route === '/nurse/monitor' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                    {/* LEFT: LIVE CAMERA (unobstructed) */}
                    <div className="xl:col-span-8">
                      <LiveCameraPanel
                        camera={camera}
                        stage1Status={stage1Status}
                        poseMode={poseMode}
                        streamSeconds={streamSeconds}
                        canvasRef={canvasRef}
                        onToggleOffline={simToggleCamera}
                      />
                    </div>

                    {/* RIGHT: ALERT & ACTION PANEL (Priority: Patient/Location -> Alert/Actions -> AI explain) */}
                    <div className={`xl:col-span-4 bg-white rounded-2xl border overflow-hidden shadow-sm ${activeIncident?.workflow_status === 'PENDING' ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20' : 'border-[#DCE4EC]'}`}>
                      <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${activeIncident?.workflow_status === 'PENDING' ? 'bg-[#FEF2F2] border-[#FECACA]' : activeIncident ? 'bg-[#FFFBEB] border-[#FDE68A]' : 'bg-[#F0FDF4] border-[#BBF7D0]'}`}>
                        <span className={`text-sm font-bold flex items-center gap-1.5 ${activeIncident?.workflow_status === 'PENDING' ? 'text-[#DC2626]' : activeIncident ? 'text-[#D97706]' : 'text-[#16A34A]'}`}>
                          {activeIncident?.workflow_status === 'PENDING' ? <AlertTriangle className="w-4 h-4" /> : activeIncident ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                          {activeIncident?.workflow_status === 'PENDING' ? 'CẢNH BÁO · MỨC CAO' : activeIncident ? 'SỰ CỐ ĐANG XỬ LÝ' : 'ĐANG GIÁM SÁT BÌNH THƯỜNG'}
                        </span>
                        <StatusBadge meta={STAGE1_BADGE[stage1Status] || STAGE1_BADGE.NORMAL} />
                      </div>

                      <div className="p-4 space-y-3 text-sm">
                        {/* Patient & Location always first */}
                        <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC] space-y-1">
                          <div className="font-bold text-[#0F172A]">{room.room_name} · {bed.bed_label} · {patient.patient_code}</div>
                          <div className="text-xs text-[#475569]">{patient.full_name} (78 tuổi) · Nguy cơ ngã: <strong className="text-[#DC2626]">Cao</strong></div>
                          <div className="text-xs text-[#475569]">BS chính: <strong>{primaryDoctor?.full_name} ({primaryDoctor?.internal_ext})</strong></div>
                        </div>

                        {activeIncident ? (
                          <>
                            <div className="text-[11px] text-[#64748B] bg-amber-50 border border-[#FDE68A] rounded-lg px-2.5 py-1.5">
                              Mức ưu tiên giao diện, không phải chẩn đoán chấn thương.
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div className="p-2.5 rounded-lg bg-slate-50 border border-[#DCE4EC]">
                                <div className="text-[#64748B]">Trạng thái xử lý</div>
                                <div className="mt-1"><StatusBadge meta={WORKFLOW_BADGE[activeIncident.workflow_status]} /></div>
                              </div>
                              <div className="p-2.5 rounded-lg bg-slate-50 border border-[#DCE4EC]">
                                <div className="text-[#64748B]">Thời điểm</div>
                                <div className="font-semibold text-[#0F172A] mt-1 tabular-nums">{formatVNTime(activeIncident.detected_at)} · {formatStreamOffset(activeIncident.stream_timestamp_ms / 1000)}</div>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-lg border border-[#DCE4EC] text-xs space-y-1.5">
                              <div><strong>Stage 1:</strong> {STAGE1_BADGE[activeIncident.stage1_status]?.label} — <span className="text-[#475569]">{activeIncident.gate_reason}</span></div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <strong>Stage 2 (Bề mặt):</strong>
                                {activeIncident.stage2_status === 'PENDING_ANALYSIS' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] font-semibold animate-pulse">
                                    <RefreshCw className="w-3 h-3 animate-spin" />
                                    Đang phân tích bề mặt...
                                  </span>
                                ) : activeIncident.stage2_status === 'COMPLETED' ? (
                                  <span className="font-semibold text-[#0F172A]">
                                    {activeIncident.surface_label}
                                    {activeIncident.surface_confidence != null ? ` (${Math.round(activeIncident.surface_confidence * 100)}%)` : ''}
                                  </span>
                                ) : (
                                  <span className="text-[#64748B] font-medium">Chưa xác định bề mặt</span>
                                )}
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-[#475569] mb-1">Ghi chú Điều dưỡng (nurse_note)</label>
                              <textarea
                                rows={2}
                                value={nurseNoteDraft}
                                onChange={(e) => setNurseNoteDraft(e.target.value)}
                                placeholder="Ghi nhận quan sát ban đầu tại giường..."
                                className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] focus:border-[#0E7490] outline-none text-xs"
                              />
                            </div>

                            {activeIncident.workflow_status === 'ORDER_ISSUED' ? (
                              <button
                                onClick={() => setRoute('/nurse/orders')}
                                className="w-full py-2.5 rounded-lg bg-[#16A34A] hover:bg-green-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                              >
                                <ClipboardCheck className="w-4 h-4" />
                                <span>Xem &amp; thực hiện y lệnh</span>
                              </button>
                            ) : (
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  onClick={() => nurseAcknowledge(activeIncident.incident_id)}
                                  disabled={activeIncident.workflow_status !== 'PENDING'}
                                  className="py-2 px-3 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-45 text-white font-semibold text-xs transition"
                                >
                                  Tiếp nhận
                                </button>
                                <button
                                  onClick={() => nurseConfirmFall(activeIncident.incident_id)}
                                  className="py-2 px-3 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white font-semibold text-xs transition"
                                >
                                  Xác nhận ngã
                                </button>
                                <button
                                  onClick={() => {
                                    setFalseAlarmTargetId(activeIncident.incident_id);
                                    setFalseAlarmReason('');
                                  }}
                                  className="py-2 px-3 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 border border-[#CBD5E1] text-[#0F172A] font-semibold text-xs transition"
                                >
                                  Báo nhầm
                                </button>
                                <button
                                  onClick={() => nurseEscalate(activeIncident.incident_id)}
                                  disabled={activeIncident.workflow_status === 'ESCALATED'}
                                  className="py-2 px-3 rounded-lg bg-[#D97706] hover:bg-amber-700 disabled:opacity-45 text-white font-semibold text-xs transition"
                                >
                                  Chuyển BS
                                </button>
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="text-xs text-[#475569] space-y-2 py-2">
                            <p>Chưa có sự cố đang mở. Camera đang theo dõi liên tục khu vực giường {bed.bed_label}.</p>
                            {stage1Status === 'TIMEOUT' && (
                              <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] font-medium">
                                Cảnh báo AI tạm gián đoạn — vui lòng quan sát trực tiếp bệnh nhân.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* BOTTOM TIMELINE BAR */}
                  <div className="bg-white border border-[#DCE4EC] rounded-2xl p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
                      <div className="text-sm font-bold text-[#0F172A]">Timeline sự kiện · Trạng thái AI · Lịch sử thao tác</div>
                      <span className="text-xs text-[#64748B]">Tắt âm báo chỉ ghi log MUTED_ALERT — không tự xác nhận hay đóng sự cố.</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                      {monitorTimelineLogs.length > 0 ? monitorTimelineLogs.map((log) => (
                        <div key={log.audit_id} className="p-2.5 rounded-xl bg-slate-50 border border-[#DCE4EC] text-xs">
                          <div className="flex items-center justify-between gap-1 font-semibold text-[#0F172A]">
                            <span className="truncate">{AUDIT_ACTION_LABEL[log.action] || log.action}</span>
                          </div>
                          <div className="text-[11px] text-[#64748B] tabular-nums mt-0.5">{formatVNTime(log.created_at)}</div>
                          <div className="text-[11px] text-[#475569] mt-1 line-clamp-2">{log.note}</div>
                        </div>
                      )) : (
                        <div className="text-xs text-[#64748B]">Chưa có mốc sự kiện.</div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ================ NURSE: ALERTS CENTER ================ */}
              {route === '/nurse/alerts' && (
                <div className="bg-white border border-[#DCE4EC] rounded-2xl shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-[#DCE4EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h2 className="text-base font-bold text-[#0F172A]">Trung tâm cảnh báo ({filteredAlerts.length})</h2>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          value={alertSearch}
                          onChange={(e) => setAlertSearch(e.target.value)}
                          placeholder="Tìm mã sự cố, bề mặt..."
                          className="pl-8 pr-3 py-1.5 rounded-lg border border-[#DCE4EC] text-xs outline-none focus:border-[#0E7490]"
                        />
                      </div>
                      <select
                        value={alertFilter}
                        onChange={(e) => setAlertFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#DCE4EC] text-xs bg-white outline-none focus:border-[#0E7490]"
                      >
                        <option value="ALL">Tất cả trạng thái</option>
                        <option value="PENDING">Chờ điều dưỡng</option>
                        <option value="ACKNOWLEDGED">Đã tiếp nhận</option>
                        <option value="FALSE_ALARM">Báo nhầm</option>
                        <option value="ESCALATED">Đã chuyển Bác sĩ</option>
                        <option value="ORDER_ISSUED">Đã có y lệnh</option>
                        <option value="RESOLVED">Đã đóng sự cố</option>
                      </select>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[700px]">
                      <thead className="bg-slate-50 text-xs text-[#475569] uppercase border-b border-[#DCE4EC]">
                        <tr>
                          <th className="text-left px-4 py-3">Sự cố</th>
                          <th className="text-left px-4 py-3">Thời điểm</th>
                          <th className="text-left px-4 py-3">Stage 1</th>
                          <th className="text-left px-4 py-3">Bề mặt Stage 2</th>
                          <th className="text-left px-4 py-3">Trạng thái</th>
                          <th className="text-right px-4 py-3">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAlerts.map((inc) => (
                          <tr key={inc.incident_id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setDrawerIncidentId(inc.incident_id)}>
                            <td className="px-4 py-3 font-semibold text-[#0F172A]">{inc.incident_id}</td>
                            <td className="px-4 py-3 text-xs tabular-nums text-[#475569]">{formatVNDateTime(inc.detected_at)}</td>
                            <td className="px-4 py-3"><StatusBadge meta={STAGE1_BADGE[inc.stage1_status] || STAGE1_BADGE.FALL_CONFIRMED} /></td>
                            <td className="px-4 py-3 text-xs">
                              {inc.stage2_status === 'PENDING_ANALYSIS' ? (
                                <span className="text-[#D97706] font-semibold">Đang phân tích bề mặt...</span>
                              ) : inc.surface_label || 'Chưa xác định bề mặt'}
                            </td>
                            <td className="px-4 py-3"><StatusBadge meta={WORKFLOW_BADGE[inc.workflow_status]} /></td>
                            <td className="px-4 py-3 text-right">
                              <button className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-xs font-semibold text-[#0E7490]">
                                Xem chi tiết
                              </button>
                            </td>
                          </tr>
                        ))}
                        {filteredAlerts.length === 0 && (
                          <tr><td colSpan={6} className="text-center py-8 text-xs text-[#64748B]">Không có sự cố phù hợp bộ lọc.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ================ SHARED: PATIENT PROFILE ================ */}
              {(route === '/nurse/patients/PT-001' || route === '/doctor/patients/PT-001') && (
                <div className="space-y-4">
                  <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-3 flex-wrap pb-4 border-b border-[#DCE4EC]">
                      <div>
                        <h2 className="text-lg font-bold text-[#0F172A]">{patient.patient_code} · {patient.full_name}</h2>
                        <p className="text-xs text-[#475569] mt-0.5">{room.building} · {room.floor} · {room.department} · {room.room_name} · {bed.bed_label}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
                        <Info className="w-3 h-3" />
                        Dữ liệu demo
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-4 text-sm">
                      <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
                        <div className="text-xs text-[#64748B]">Ngày sinh / Giới tính</div>
                        <div className="font-semibold mt-0.5">12/05/1948 (78 tuổi) · {patient.gender}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
                        <div className="text-xs text-[#64748B]">Nguy cơ té ngã</div>
                        <div className="font-bold text-[#DC2626] mt-0.5">Cao (HIGH)</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
                        <div className="text-xs text-[#64748B]">Liên hệ người nhà</div>
                        <div className="font-semibold mt-0.5 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-[#0E7490]" />{patient.emergency_contact_name} · {patient.emergency_contact_phone}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
                        <div className="text-xs text-[#64748B]">Bác sĩ chính phụ trách</div>
                        <div className="font-semibold mt-0.5">{primaryDoctor?.full_name} (Máy lẻ {primaryDoctor?.internal_ext})</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
                        <div className="text-xs text-[#64748B]">Điều dưỡng phụ trách ca</div>
                        <div className="font-semibold mt-0.5">{assignedNurse?.full_name} (CA-SANG)</div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
                        <div className="text-xs text-[#64748B]">Giường / Camera giám sát</div>
                        <div className="font-semibold mt-0.5">{bed.bed_code} · {camera.camera_code}</div>
                      </div>
                    </div>

                    <div className="mt-4 p-4 rounded-xl bg-[#ECFEFF]/60 border border-[#A5F3FC]">
                      <div className="text-xs font-bold text-[#0E7490] uppercase mb-1">Tóm tắt y khoa (medical_summary — chỉ hiển thị trong hồ sơ)</div>
                      <p className="text-sm text-[#0F172A] leading-relaxed">{patient.medical_summary}</p>
                    </div>
                  </div>

                  <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-5 py-3.5 border-b border-[#DCE4EC] font-bold text-sm">Lịch sử sự cố liên quan ({db.incidents.length})</div>
                    <div className="divide-y divide-slate-100">
                      {db.incidents.map((inc) => (
                        <div key={inc.incident_id} className="px-5 py-3 flex items-center justify-between gap-3 flex-wrap text-sm hover:bg-slate-50">
                          <div>
                            <div className="font-semibold">{inc.incident_id} <span className="text-xs text-[#64748B] font-normal tabular-nums">· {formatVNDateTime(inc.detected_at)}</span></div>
                            <div className="text-xs text-[#475569]">{inc.false_alarm_reason ? `Báo nhầm: ${inc.false_alarm_reason}` : inc.nurse_note || inc.gate_reason}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge meta={WORKFLOW_BADGE[inc.workflow_status]} />
                            <button onClick={() => setDrawerIncidentId(inc.incident_id)} className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white text-xs font-semibold text-[#0E7490]">Chi tiết</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ================ SHARED: HISTORY ================ */}
              {(route === '/nurse/history' || route === '/doctor/history') && (
                <div className="space-y-4">
                  <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-5 py-3.5 border-b border-[#DCE4EC] font-bold text-sm">Sự cố đã xử lý &amp; Báo nhầm</div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm min-w-[680px]">
                        <thead className="bg-slate-50 text-xs text-[#475569] uppercase border-b border-[#DCE4EC]">
                          <tr>
                            <th className="text-left px-4 py-3">Mã sự cố</th>
                            <th className="text-left px-4 py-3">Phát hiện</th>
                            <th className="text-left px-4 py-3">Trạng thái</th>
                            <th className="text-left px-4 py-3">Ghi chú / Lý do</th>
                            <th className="text-right px-4 py-3">Audit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {db.incidents.map((inc) => (
                            <tr key={inc.incident_id} className="hover:bg-slate-50">
                              <td className="px-4 py-3 font-semibold">{inc.incident_id}</td>
                              <td className="px-4 py-3 text-xs tabular-nums text-[#475569]">{formatVNDateTime(inc.detected_at)}</td>
                              <td className="px-4 py-3"><StatusBadge meta={WORKFLOW_BADGE[inc.workflow_status]} /></td>
                              <td className="px-4 py-3 text-xs text-[#475569]">{inc.false_alarm_reason ? `Báo nhầm: ${inc.false_alarm_reason}` : inc.nurse_note || '—'}</td>
                              <td className="px-4 py-3 text-right">
                                <button onClick={() => setDrawerIncidentId(inc.incident_id)} className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-xs font-semibold text-[#0E7490]">Xem timeline</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ================ SHARED: ORDERS ================ */}
              {(route === '/nurse/orders' || route === '/doctor/orders') && (
                <div className="space-y-3">
                  <div className="bg-white border border-[#DCE4EC] rounded-2xl px-5 py-3.5 shadow-sm flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[#0F172A]">Y lệnh / Ghi chú ({db.doctor_orders.length})</h2>
                    <span className="text-xs text-[#64748B]">Đồng bộ realtime giữa Điều dưỡng &amp; Bác sĩ</span>
                  </div>

                  {db.doctor_orders.map((ord) => (
                    <div key={ord.order_id} className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm space-y-3">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-[#0F172A]">{ord.order_id} · Sự cố {ord.incident_id}</span>
                            <StatusBadge meta={ORDER_BADGE[ord.status]} />
                          </div>
                          <div className="text-xs text-[#64748B] mt-0.5 tabular-nums">Bác sĩ: {getUserName(ord.doctor_id)} · Tạo lúc {formatVNDateTime(ord.created_at)}</div>
                        </div>
                        {!isNurse && ord.status === 'ISSUED' && (
                          <button onClick={() => doctorCancelOrder(ord.order_id)} className="px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold hover:bg-red-100">
                            Hủy y lệnh
                          </button>
                        )}
                      </div>

                      {ord.assessment_note && (
                        <div className="text-xs bg-slate-50 border border-[#DCE4EC] rounded-lg p-3">
                          <strong>Đánh giá lâm sàng:</strong> {ord.assessment_note}
                        </div>
                      )}
                      <div className="text-sm bg-[#ECFEFF]/55 border border-[#A5F3FC] rounded-lg p-3">
                        <strong className="text-[#0E7490]">Nội dung y lệnh:</strong> {ord.order_content}
                      </div>

                      {isNurse && ['ISSUED', 'IN_PROGRESS'].includes(ord.status) && (
                        <div className="pt-2 border-t border-[#DCE4EC] flex flex-col sm:flex-row gap-2">
                          <input
                            value={orderNotes[ord.order_id] || ''}
                            onChange={(e) => setOrderNotes((prev) => ({ ...prev, [ord.order_id]: e.target.value }))}
                            placeholder="Ghi chú thực hiện y lệnh (execution_note)..."
                            className="flex-1 px-3 py-2 rounded-lg border border-[#DCE4EC] text-xs outline-none focus:border-[#0E7490]"
                          />
                          {ord.status === 'ISSUED' && (
                            <button onClick={() => nurseStartOrder(ord.order_id)} className="px-3 py-2 rounded-lg bg-[#D97706] hover:bg-amber-700 text-white text-xs font-semibold shrink-0">
                              Bắt đầu thực hiện
                            </button>
                          )}
                          <button onClick={() => nurseCompleteOrderAndResolve(ord)} className="px-3.5 py-2 rounded-lg bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold shrink-0">
                            Hoàn tất &amp; Đóng sự cố
                          </button>
                        </div>
                      )}

                      {ord.status === 'COMPLETED' && (
                        <div className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
                          ✓ Thực hiện bởi <strong>{getUserName(ord.executed_by_nurse_id)}</strong> lúc <span className="tabular-nums">{formatVNDateTime(ord.executed_at)}</span> — {ord.execution_note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* ================ DOCTOR: OVERVIEW ================ */}
              {route === '/doctor/overview' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                      <div className="text-xs font-semibold text-[#64748B]">Ca chờ đánh giá</div>
                      <div className={`text-3xl font-bold mt-1 tabular-nums ${escalatedCount > 0 ? 'text-[#D97706]' : 'text-[#0F172A]'}`}>{escalatedCount}</div>
                    </div>
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                      <div className="text-xs font-semibold text-[#64748B]">Đã có y lệnh</div>
                      <div className="text-3xl font-bold mt-1 tabular-nums text-[#0E7490]">{db.incidents.filter((i) => i.workflow_status === 'ORDER_ISSUED').length}</div>
                    </div>
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
                      <div className="text-xs font-semibold text-[#64748B]">Đã đóng sự cố</div>
                      <div className="text-3xl font-bold mt-1 tabular-nums text-[#16A34A]">{db.incidents.filter((i) => i.workflow_status === 'RESOLVED').length}</div>
                    </div>
                  </div>
                  <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      <h3 className="text-base font-bold text-[#0F172A]">Hàng đợi ca được chuyển từ Điều dưỡng</h3>
                      <p className="text-xs text-[#475569] mt-1">Hiện có {escalatedCount} ca đang chờ Bác sĩ xem xét và ra y lệnh.</p>
                    </div>
                    <button onClick={() => setRoute('/doctor/cases')} className="px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-sm font-semibold">
                      Mở Ca cần đánh giá →
                    </button>
                  </div>
                </div>
              )}

              {/* ================ DOCTOR: CASES (DEFAULT) ================ */}
              {route === '/doctor/cases' && (
                <div className="space-y-4">
                  <div className="bg-white border border-[#DCE4EC] rounded-2xl px-4 py-3 shadow-sm flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setDocQueueTab('ESCALATED')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${docQueueTab === 'ESCALATED' ? 'bg-[#0E7490] text-white' : 'bg-slate-100 text-[#475569] hover:bg-slate-200'}`}
                      >
                        Ca chờ đánh giá ({escalatedCount})
                      </button>
                      <button
                        onClick={() => setDocQueueTab('ALL_REVIEWED')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${docQueueTab === 'ALL_REVIEWED' ? 'bg-[#0E7490] text-white' : 'bg-slate-100 text-[#475569] hover:bg-slate-200'}`}
                      >
                        Đã kê y lệnh / Đã đóng
                      </button>
                    </div>
                    <span className="text-xs text-[#64748B]">AI không chẩn đoán chấn thương — Bác sĩ quyết định chuyên môn.</span>
                  </div>

                  {currentDocCase ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Left: Snapshot + AI + Nurse note */}
                      <div className="lg:col-span-6 space-y-4">
                        <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
                          <div className="px-4 py-2.5 bg-slate-50 border-b border-[#DCE4EC] text-xs font-bold text-[#0F172A]">Snapshot / Clip ngắn sự kiện ({currentDocCase.incident_id})</div>
                          {currentDocCase.snapshot_path ? (
                            <img src={currentDocCase.snapshot_path} alt="Snapshot sự kiện" className="w-full block bg-[#0F172A]" />
                          ) : (
                            <div className="p-8 text-center text-xs text-[#64748B]">Không có ảnh snapshot.</div>
                          )}
                        </div>

                        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 text-sm space-y-1.5">
                          <div className="font-bold text-[#D97706]">Kết quả AI (tham khảo)</div>
                          <div className="text-xs text-[#0F172A]"><strong>Stage 1:</strong> {STAGE1_BADGE[currentDocCase.stage1_status]?.label} · <span className="tabular-nums">{formatVNDateTime(currentDocCase.detected_at)}</span></div>
                          <div className="text-xs text-[#0F172A]">
                            <strong>Stage 2:</strong>{' '}
                            {currentDocCase.stage2_status === 'COMPLETED'
                              ? `${currentDocCase.surface_label}${currentDocCase.surface_confidence != null ? ` (${Math.round(currentDocCase.surface_confidence * 100)}%)` : ''}`
                              : currentDocCase.stage2_status === 'PENDING_ANALYSIS'
                                ? 'Đang phân tích bề mặt...'
                                : 'Chưa xác định bề mặt'}
                          </div>
                        </div>

                        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-4 text-sm">
                          <div className="font-bold text-[#0F172A] mb-1">Ghi chú Điều dưỡng bàn giao</div>
                          <p className="text-xs text-[#475569] leading-relaxed">{currentDocCase.nurse_note || 'Không có ghi chú thêm.'}</p>
                        </div>
                      </div>

                      {/* Right: Patient summary + Order form */}
                      <div className="lg:col-span-6 space-y-4">
                        <div className="bg-[#ECFEFF]/70 border border-[#A5F3FC] rounded-2xl p-4">
                          <div className="font-bold text-sm text-[#0F172A]">{patient.patient_code} · {patient.full_name} · 78 tuổi</div>
                          <div className="text-xs text-[#475569] mt-1">Nguy cơ ngã: <strong className="text-[#DC2626]">Cao</strong> · Liên hệ người nhà: {patient.emergency_contact_name} ({patient.emergency_contact_phone})</div>
                        </div>

                        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-[#0F172A]">Đánh giá &amp; Y lệnh</h3>
                            <StatusBadge meta={WORKFLOW_BADGE[currentDocCase.workflow_status]} />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Đánh giá lâm sàng (assessment_note)</label>
                            <textarea
                              rows={3}
                              value={docAssessment}
                              onChange={(e) => setDocAssessment(e.target.value)}
                              placeholder="Nhập nhận định sau khi xem ca..."
                              className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] text-sm outline-none focus:border-[#0E7490]"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Nội dung y lệnh * (order_content)</label>
                            <textarea
                              rows={3}
                              value={docOrderContent}
                              onChange={(e) => setDocOrderContent(e.target.value)}
                              placeholder="Chỉ định theo dõi / xử trí..."
                              className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] text-sm outline-none focus:border-[#0E7490]"
                            />
                          </div>

                          <button
                            onClick={() => doctorSubmitOrder(currentDocCase.incident_id)}
                            className="w-full py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                          >
                            <Send className="w-4 h-4" />
                            <span>Gửi y lệnh cho Điều dưỡng</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-[#DCE4EC] rounded-2xl p-10 text-center text-sm text-[#64748B]">
                      Hiện không có ca nào trong danh sách này. Dùng thanh <strong>Kiểm thử nghiệm thu MVP</strong> ở mép dưới để giả lập ngã và chuyển ca cho Bác sĩ.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* ====================================================================
          COLLAPSIBLE QA ACCEPTANCE TEST STRIP (BOTTOM, DEFAULT COLLAPSED)
          ==================================================================== */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-5xl rounded-xl border border-slate-700 bg-[#0F172A] text-white shadow-xl overflow-hidden">
        <button
          onClick={() => setQaOpen((o) => !o)}
          className="w-full px-4 py-2 flex items-center justify-between gap-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 transition"
        >
          <span className="flex items-center gap-2">
            <Beaker className="w-3.5 h-3.5 text-sky-400" />
            <span>Kiểm thử nghiệm thu MVP (chỉ dùng demo)</span>
          </span>
          {qaOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>

        {qaOpen && (
          <div className="p-3 flex flex-wrap gap-2 items-center text-[11.5px]">
            <button onClick={() => simFall(false)} className="px-2.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 font-semibold">1. Giả lập ngã (S1 → S2 async)</button>
            <button onClick={() => simFall(true)} className="px-2.5 py-1.5 rounded-lg bg-[#B45309] hover:bg-amber-700 font-semibold">2. Giả lập ngã + S2 Timeout</button>
            <button onClick={simDuplicateEvent} className="px-2.5 py-1.5 rounded-lg bg-slate-600 hover:bg-slate-500 font-semibold">3. Gửi trùng event</button>
            <button onClick={simADL} className="px-2.5 py-1.5 rounded-lg bg-[#D97706] hover:bg-amber-600 font-semibold">4. Sinh hoạt bình thường (ADL)</button>
            <button onClick={simToggleCamera} className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-500 font-semibold">
              5. {camera.status === 'ONLINE' ? 'Mất kết nối (OFFLINE)' : 'Kết nối lại camera'}
            </button>
            <button onClick={simStage1Timeout} className="px-2.5 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 font-semibold">6. Stage 1 Timeout</button>
            <button onClick={() => setRoute(isNurse ? '/doctor/cases' : '/nurse/monitor')} className="px-2.5 py-1.5 rounded-lg bg-rose-900 hover:bg-rose-800 border border-rose-500 font-semibold">
              7. Test chặn RBAC (403)
            </button>
            <button onClick={() => quickSwitchRole(isNurse ? 'DOCTOR' : 'NURSE')} className="px-2.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] font-semibold">
              8. Chuyển vai trò ({isNurse ? '→ BS' : '→ ĐD'})
            </button>
            <button onClick={handleResetDemo} className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 font-semibold inline-flex items-center gap-1">
              <RotateCcw className="w-3 h-3" />
              9. Đặt lại dữ liệu demo
            </button>
          </div>
        )}
      </div>

      {/* ====================================================================
          FALSE ALARM MODAL (REQUIRED REASON)
          ==================================================================== */}
      {falseAlarmTargetId && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4" onClick={() => setFalseAlarmTargetId(null)}>
          <div className="bg-white rounded-2xl border border-[#DCE4EC] shadow-xl max-w-md w-full p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F172A]">Đánh dấu báo nhầm</h3>
              <button onClick={() => setFalseAlarmTargetId(null)} className="text-[#64748B] hover:text-[#0F172A]"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-[#475569]">Bắt buộc nhập lý do báo nhầm (<code className="font-mono">false_alarm_reason</code>) để lưu vào lịch sử kiểm toán.</p>
            <textarea
              rows={3}
              value={falseAlarmReason}
              onChange={(e) => setFalseAlarmReason(e.target.value)}
              placeholder="Ví dụ: Bệnh nhân cúi xuống nhặt dép..."
              className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] text-sm outline-none focus:border-[#0E7490]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setFalseAlarmTargetId(null)} className="px-3.5 py-2 rounded-lg border border-[#DCE4EC] text-xs font-semibold text-[#475569] hover:bg-slate-50">Hủy</button>
              <button
                onClick={submitFalseAlarm}
                disabled={!falseAlarmReason.trim()}
                className="px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-45 text-white text-xs font-semibold"
              >
                Xác nhận báo nhầm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          INCIDENT DETAIL DRAWER
          ==================================================================== */}
      {drawerInc && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex justify-end" onClick={() => setDrawerIncidentId(null)}>
          <div className="bg-white w-full max-w-xl h-full shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-[#DCE4EC] bg-slate-50 flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-[#0F172A]">{drawerInc.incident_id}</h3>
                  <StatusBadge meta={WORKFLOW_BADGE[drawerInc.workflow_status]} />
                </div>
                <div className="text-xs text-[#64748B] tabular-nums mt-0.5">{formatVNDateTime(drawerInc.detected_at)} · {room.room_name} · {bed.bed_label}</div>
              </div>
              <button onClick={() => setDrawerIncidentId(null)} className="p-1.5 rounded-lg hover:bg-slate-200 text-[#475569]"><X className="w-5 h-5" /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
              {drawerInc.snapshot_path && (
                <div className="rounded-xl overflow-hidden border border-[#DCE4EC] bg-[#0F172A]">
                  <img src={drawerInc.snapshot_path} alt="Snapshot sự cố" className="w-full block" />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-[#DCE4EC]">
                  <div className="text-[#64748B]">Stage 1</div>
                  <div className="mt-1"><StatusBadge meta={STAGE1_BADGE[drawerInc.stage1_status] || STAGE1_BADGE.FALL_CONFIRMED} /></div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-[#DCE4EC]">
                  <div className="text-[#64748B]">Bề mặt Stage 2</div>
                  <div className="font-semibold text-[#0F172A] mt-1">
                    {drawerInc.stage2_status === 'PENDING_ANALYSIS'
                      ? 'Đang phân tích bề mặt...'
                      : drawerInc.surface_label || 'Chưa xác định bề mặt'}
                  </div>
                </div>
              </div>

              {drawerInc.false_alarm_reason && (
                <div className="p-3 rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] text-xs">
                  <strong>Lý do báo nhầm:</strong> {drawerInc.false_alarm_reason}
                </div>
              )}
              {drawerInc.nurse_note && (
                <div className="p-3 rounded-lg bg-slate-50 border border-[#DCE4EC] text-xs">
                  <strong>Ghi chú Điều dưỡng:</strong> {drawerInc.nurse_note}
                </div>
              )}

              <div>
                <div className="text-xs font-bold text-[#0F172A] uppercase mb-2">Nhật ký kiểm toán (incident_audit_logs)</div>
                <div className="border border-[#DCE4EC] rounded-xl divide-y divide-slate-100">
                  {drawerAudits.map((a) => (
                    <div key={a.audit_id} className="p-3 text-xs">
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>{AUDIT_ACTION_LABEL[a.action] || a.action}</span>
                        <span className="tabular-nums text-[#64748B] font-normal">{formatVNDateTime(a.created_at)}</span>
                      </div>
                      <div className="text-[#475569] mt-0.5">{getUserName(a.actor_id)} ({a.actor_role_snapshot}) — {a.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TOAST NOTIFICATIONS
          ==================================================================== */}
      <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-32px)] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-3.5 py-2.5 rounded-xl shadow-lg border text-xs font-medium text-white flex items-start gap-2 ${
              t.type === 'danger' ? 'bg-[#DC2626] border-red-400'
              : t.type === 'success' ? 'bg-[#16A34A] border-green-400'
              : t.type === 'warning' ? 'bg-[#D97706] border-amber-400'
              : 'bg-[#0F172A] border-slate-600'
            }`}
          >
            <span className="flex-1">{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}