import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  User,
  VideoOff,
} from 'lucide-react';
import { LiveCameraPanel } from '../../components/LiveCameraPanel';
import { StatusBadge } from '../../components/StatusBadge';
import { AUDIT_ACTION_LABEL, STAGE1_BADGE, WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { buildMediaUrl } from '../../services/apiClient';
import { formatStreamOffset, formatVNTime } from '../../utils/format';

const AI_ACTIONS = new Set(['INCIDENT_CREATED', 'STAGE2_UPDATED']);

function formatWaitDuration(detectedAt: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(detectedAt).getTime()) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function NurseMonitorPage() {
  const navigate = useNavigate();
  const {
    room,
    bed,
    camera,
    patient,
    primaryDoctor,
    assignedNurse,
    activeIncident,
    timelineLogs,
    stage1Status,
    poseMode,
    streamSeconds,
    canvasRef,
    refreshData,
    setDrawerIncidentId,
    nurseAcknowledge,
    nurseConfirmFall,
    openFalseAlarmModal,
  } = useTelecare();

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const activeIncId = activeIncident?.incident_id || '';
  const nurseNoteDraft =
    activeIncId && activeIncId in noteDrafts
      ? noteDrafts[activeIncId]
      : activeIncident?.nurse_note || '';
  const setNurseNoteDraft = (val: string) => {
    if (!activeIncId) return;
    setNoteDrafts((prev) => ({ ...prev, [activeIncId]: val }));
  };

  const aiTimelineLogs = timelineLogs.filter((l) => AI_ACTIONS.has(l.action));
  const staffTimelineLogs = timelineLogs.filter((l) => !AI_ACTIONS.has(l.action));
  const isCamOffline = camera.status === 'OFFLINE';
  const isCamReconnecting = camera.status === 'RECONNECTING';
  const activeSnapshotSrc = activeIncident
    ? buildMediaUrl(activeIncident.snapshot_url || activeIncident.snapshot_path)
    : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT (~65%): LIVE CAMERA (never obstructed) */}
        <div className="xl:col-span-8">
          <LiveCameraPanel
            camera={camera}
            stage1Status={stage1Status}
            poseMode={poseMode}
            streamSeconds={streamSeconds}
            canvasRef={canvasRef}
            onToggleOffline={() => void refreshData()}
          />
        </div>

        {/* RIGHT (~35%): ALERT & ACTION PANEL */}
        <div
          className={`xl:col-span-4 bg-white rounded-2xl border overflow-hidden shadow-sm ${
            activeIncident?.workflow_status === 'PENDING'
              ? 'border-[#DC2626] ring-2 ring-[#DC2626]/20'
              : !activeIncident && isCamOffline
                ? 'border-[#FECACA]'
                : 'border-[#DCE4EC]'
          }`}
        >
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
              activeIncident?.workflow_status === 'PENDING'
                ? 'bg-[#FEF2F2] border-[#FECACA]'
                : activeIncident
                  ? 'bg-[#FFFBEB] border-[#FDE68A]'
                  : isCamOffline
                    ? 'bg-[#FEF2F2] border-[#FECACA]'
                    : isCamReconnecting
                      ? 'bg-[#FFFBEB] border-[#FDE68A]'
                      : 'bg-[#F0FDF4] border-[#BBF7D0]'
            }`}
          >
            <span
              className={`text-sm font-bold flex items-center gap-1.5 ${
                activeIncident?.workflow_status === 'PENDING'
                  ? 'text-[#DC2626]'
                  : activeIncident
                    ? 'text-[#D97706]'
                    : isCamOffline
                      ? 'text-[#DC2626]'
                      : isCamReconnecting
                        ? 'text-[#D97706]'
                        : 'text-[#16A34A]'
              }`}
            >
              {activeIncident?.workflow_status === 'PENDING' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : activeIncident ? (
                <AlertCircle className="w-4 h-4" />
              ) : isCamOffline ? (
                <VideoOff className="w-4 h-4" />
              ) : isCamReconnecting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {activeIncident?.workflow_status === 'PENDING'
                ? 'CẢNH BÁO · MỨC CAO'
                : activeIncident
                  ? 'SỰ CỐ ĐANG XỬ LÝ'
                  : isCamOffline
                    ? 'CHƯA BẬT / MẤT KẾT NỐI CAMERA'
                    : isCamReconnecting
                      ? 'ĐANG KẾT NỐI LẠI CAMERA'
                      : 'ĐANG GIÁM SÁT BÌNH THƯỜNG'}
            </span>
            <StatusBadge meta={STAGE1_BADGE[stage1Status] || STAGE1_BADGE.NORMAL} />
          </div>

          <div className="p-4 space-y-3 text-sm">
            {/* Priority 1: Patient & Location */}
            <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC] space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-[#0F172A]">
                  {room.room_name} · {bed.bed_label} · {patient.patient_code}
                </div>
                <Link
                  to={`/nurse/patients/${patient.patient_code}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E7490] hover:underline shrink-0"
                >
                  <User className="w-3 h-3" />
                  <span>Hồ sơ đầy đủ</span>
                </Link>
              </div>
              <div className="text-xs text-[#475569]">
                {patient.full_name} (78 tuổi) · Nguy cơ ngã:{' '}
                <strong className="text-[#DC2626]">Cao</strong>
              </div>
              <div className="text-xs text-[#475569]">
                BS chính:{' '}
                <strong>
                  {primaryDoctor?.full_name || '—'}
                  {primaryDoctor?.internal_ext ? ` · Máy lẻ ${primaryDoctor.internal_ext}` : ''}
                </strong>
              </div>
              <div className="text-xs text-[#475569]">
                ĐD phụ trách:{' '}
                <strong>
                  {assignedNurse?.full_name || '—'}
                  {assignedNurse?.internal_ext ? ` · Máy lẻ ${assignedNurse.internal_ext}` : ''}
                </strong>
              </div>
            </div>

            {activeIncident ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 border border-[#DCE4EC] rounded-lg px-2.5 py-1.5">
                  <span className="font-mono text-[#0F172A]" title={activeIncident.incident_id}>
                    INC: <strong>{activeIncident.incident_id.slice(0, 8)}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#DC2626] tabular-nums">
                    <Clock className="w-3 h-3" />
                    Chờ: {formatWaitDuration(activeIncident.detected_at, nowMs)}
                  </span>
                </div>

                {activeSnapshotSrc && (
                  <button
                    type="button"
                    onClick={() => setDrawerIncidentId(activeIncident.incident_id)}
                    className="w-full rounded-lg overflow-hidden border border-[#DCE4EC] bg-[#0F172A] block hover:opacity-95 transition"
                    title="Bấm để xem chi tiết & phóng to ảnh snapshot"
                  >
                    <img
                      src={activeSnapshotSrc}
                      alt="Snapshot bằng chứng"
                      className="w-full max-h-36 object-cover block"
                    />
                  </button>
                )}

                <div className="text-[11px] text-[#64748B] bg-amber-50 border border-[#FDE68A] rounded-lg px-2.5 py-1.5">
                  Mức ưu tiên giao diện — AI chỉ hỗ trợ cảnh báo, không chẩn đoán chấn thương.
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-[#DCE4EC]">
                    <div className="text-[#64748B]">Trạng thái xử lý</div>
                    <div className="mt-1">
                      <StatusBadge meta={WORKFLOW_BADGE[activeIncident.workflow_status]} />
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-[#DCE4EC]">
                    <div className="text-[#64748B]">Thời điểm phát hiện</div>
                    <div className="font-semibold text-[#0F172A] mt-1 tabular-nums">
                      {formatVNTime(activeIncident.detected_at)} ·{' '}
                      {formatStreamOffset(activeIncident.stream_timestamp_ms / 1000)}
                    </div>
                  </div>
                </div>

                {/* AI Explanation */}
                <div className="p-2.5 rounded-lg border border-[#DCE4EC] text-xs space-y-1.5">
                  <div>
                    <strong>Stage 1:</strong> {STAGE1_BADGE[activeIncident.stage1_status]?.label}
                    {activeIncident.rf_score != null
                      ? ` (${Math.round(activeIncident.rf_score * 100)}%)`
                      : ''}{' '}
                    — <span className="text-[#475569]">{activeIncident.gate_reason}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <strong>Stage 2 (Bề mặt):</strong>
                    {activeIncident.stage2_status === 'PENDING_ANALYSIS' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] font-semibold animate-pulse">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        Đang phân tích bề mặt...
                      </span>
                    ) : activeIncident.stage2_status === 'COMPLETED' &&
                      activeIncident.surface_label ? (
                      <span className="font-semibold text-[#0F172A]">
                        {activeIncident.surface_label}
                        {activeIncident.surface_confidence != null
                          ? ` (${Math.round(activeIncident.surface_confidence * 100)}%)`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-[#64748B] font-medium">Chưa xác định bề mặt</span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#475569] mb-1">
                    Ghi chú Điều dưỡng bàn giao (nurse_note)
                  </label>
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
                    type="button"
                    onClick={() => navigate('/nurse/orders')}
                    className="w-full py-2.5 rounded-lg bg-[#16A34A] hover:bg-green-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Xem &amp; thực hiện y lệnh</span>
                  </button>
                ) : activeIncident.workflow_status === 'ESCALATED' ? (
                  <div className="space-y-2">
                    <div className="px-3 py-2 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] text-xs font-medium">
                      Đã xác nhận ngã và tự động chuyển cho{' '}
                      <strong>{primaryDoctor?.full_name || 'Bác sĩ'}</strong> đánh giá.
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openFalseAlarmModal(activeIncident.incident_id, nurseNoteDraft)
                      }
                      className="w-full py-2 px-3 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 border border-[#CBD5E1] text-[#0F172A] font-semibold text-xs transition"
                    >
                      Báo nhầm
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => nurseAcknowledge(activeIncident.incident_id, nurseNoteDraft)}
                        disabled={activeIncident.workflow_status !== 'PENDING'}
                        className="py-2 px-3 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-45 text-white font-semibold text-xs transition"
                      >
                        Tiếp nhận
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openFalseAlarmModal(activeIncident.incident_id, nurseNoteDraft)
                        }
                        className="py-2 px-3 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 border border-[#CBD5E1] text-[#0F172A] font-semibold text-xs transition"
                      >
                        Báo nhầm
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => nurseConfirmFall(activeIncident.incident_id, nurseNoteDraft)}
                      className="w-full py-2.5 px-3 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white font-semibold text-xs transition"
                    >
                      Xác nhận ngã
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-[#475569] space-y-2 py-2">
                {isCamOffline ? (
                  <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] font-medium">
                    Camera đang tắt hoặc mất kết nối — hệ thống chưa nhận luồng giám sát. Vui lòng
                    bật camera / chọn video hoặc quan sát trực tiếp bệnh nhân.
                  </div>
                ) : isCamReconnecting ? (
                  <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] font-medium">
                    Đang thử kết nối lại camera — vui lòng quan sát trực tiếp bệnh nhân.
                  </div>
                ) : (
                  <p>
                    Chưa có sự cố đang mở. Camera đang theo dõi liên tục khu vực {bed.bed_label}.
                  </p>
                )}
                {(stage1Status === 'TIMEOUT' || stage1Status === 'MODEL_UNAVAILABLE') && (
                  <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] font-medium">
                    Cảnh báo AI tạm gián đoạn — vui lòng quan sát trực tiếp bệnh nhân.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM TIMELINE BAR (split AI vs Staff actions) */}
      <div className="bg-white border border-[#DCE4EC] rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-sm font-bold text-[#0F172A]">
            Timeline sự kiện (tách riêng AI &amp; Nhân viên xử lý)
          </div>
          <span className="text-xs text-[#64748B]">
            Tắt âm báo chỉ ghi log <code className="font-mono">MUTED_ALERT</code> — không tự xác
            nhận hay đóng sự cố.
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/50 p-3 space-y-2">
            <div className="text-xs font-bold text-[#B45309] uppercase">
              Timeline AI ({aiTimelineLogs.length})
            </div>
            {aiTimelineLogs.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {aiTimelineLogs.map((log) => (
                  <div
                    key={log.audit_id}
                    className="p-2 rounded-lg bg-white border border-[#FDE68A] text-xs"
                  >
                    <div className="font-semibold text-[#0F172A] truncate">
                      {AUDIT_ACTION_LABEL[log.action] || log.action}
                    </div>
                    <div className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                      {formatVNTime(log.created_at)}
                    </div>
                    <div className="text-[11px] text-[#475569] mt-1 line-clamp-2">{log.note}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#64748B]">Chưa có mốc AI.</div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE4EC] bg-slate-50/70 p-3 space-y-2">
            <div className="text-xs font-bold text-[#0E7490] uppercase">
              Timeline nhân viên xử lý ({staffTimelineLogs.length})
            </div>
            {staffTimelineLogs.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {staffTimelineLogs.map((log) => (
                  <div
                    key={log.audit_id}
                    className="p-2 rounded-lg bg-white border border-[#DCE4EC] text-xs"
                  >
                    <div className="font-semibold text-[#0F172A] truncate">
                      {AUDIT_ACTION_LABEL[log.action] || log.action}
                    </div>
                    <div className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                      {formatVNTime(log.created_at)} · {log.actor_name || log.actor_role_snapshot}
                    </div>
                    <div className="text-[11px] text-[#475569] mt-1 line-clamp-2">{log.note}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#64748B]">Chưa có thao tác nhân viên.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
