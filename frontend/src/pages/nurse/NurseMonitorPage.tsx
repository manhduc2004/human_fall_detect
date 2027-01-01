import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
} from 'lucide-react';
import { LiveCameraPanel } from '../../components/LiveCameraPanel';
import { StatusBadge } from '../../components/StatusBadge';
import { AUDIT_ACTION_LABEL, STAGE1_BADGE, WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { formatStreamOffset, formatVNTime } from '../../utils/format';

export function NurseMonitorPage() {
  const navigate = useNavigate();
  const {
    room,
    bed,
    camera,
    patient,
    primaryDoctor,
    activeIncident,
    timelineLogs,
    stage1Status,
    poseMode,
    streamSeconds,
    canvasRef,
    refreshData,
    nurseAcknowledge,
    nurseConfirmFall,
    openFalseAlarmModal,
    nurseEscalate,
  } = useTelecare();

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

  const monitorTimelineLogs = timelineLogs.slice(-6);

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
              : 'border-[#DCE4EC]'
          }`}
        >
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
              activeIncident?.workflow_status === 'PENDING'
                ? 'bg-[#FEF2F2] border-[#FECACA]'
                : activeIncident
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
                    : 'text-[#16A34A]'
              }`}
            >
              {activeIncident?.workflow_status === 'PENDING' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : activeIncident ? (
                <AlertCircle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              {activeIncident?.workflow_status === 'PENDING'
                ? 'CẢNH BÁO · MỨC CAO'
                : activeIncident
                  ? 'SỰ CỐ ĐANG XỬ LÝ'
                  : 'ĐANG GIÁM SÁT BÌNH THƯỜNG'}
            </span>
            <StatusBadge meta={STAGE1_BADGE[stage1Status] || STAGE1_BADGE.NORMAL} />
          </div>

          <div className="p-4 space-y-3 text-sm">
            {/* Priority 1: Patient & Location */}
            <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC] space-y-1">
              <div className="font-bold text-[#0F172A]">
                {room.room_name} · {bed.bed_label} · {patient.patient_code}
              </div>
              <div className="text-xs text-[#475569]">
                {patient.full_name} (78 tuổi) · Nguy cơ ngã:{' '}
                <strong className="text-[#DC2626]">Cao</strong>
              </div>
              <div className="text-xs text-[#475569]">
                BS chính:{' '}
                <strong>
                  {primaryDoctor?.full_name} · Máy lẻ {primaryDoctor?.internal_ext}
                </strong>
              </div>
            </div>

            {activeIncident ? (
              <>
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
                ) : (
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
                      onClick={() => nurseConfirmFall(activeIncident.incident_id, nurseNoteDraft)}
                      className="py-2 px-3 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white font-semibold text-xs transition"
                    >
                      Xác nhận ngã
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
                    <button
                      type="button"
                      onClick={() => nurseEscalate(activeIncident.incident_id, nurseNoteDraft)}
                      disabled={activeIncident.workflow_status === 'ESCALATED'}
                      className="py-2 px-3 rounded-lg bg-[#D97706] hover:bg-amber-700 disabled:opacity-45 text-white font-semibold text-xs transition"
                    >
                      Chuyển Bác sĩ
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-[#475569] space-y-2 py-2">
                <p>
                  Chưa có sự cố đang mở. Camera đang theo dõi liên tục khu vực {bed.bed_label}.
                </p>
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

      {/* BOTTOM TIMELINE BAR */}
      <div className="bg-white border border-[#DCE4EC] rounded-2xl p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <div className="text-sm font-bold text-[#0F172A]">
            Timeline sự kiện · Trạng thái AI · Lịch sử thao tác
          </div>
          <span className="text-xs text-[#64748B]">
            Tắt âm báo chỉ ghi log <code className="font-mono">MUTED_ALERT</code> — không tự xác
            nhận hay đóng sự cố.
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          {monitorTimelineLogs.length > 0 ? (
            monitorTimelineLogs.map((log) => (
              <div
                key={log.audit_id}
                className="p-2.5 rounded-xl bg-slate-50 border border-[#DCE4EC] text-xs"
              >
                <div className="font-semibold text-[#0F172A] truncate">
                  {AUDIT_ACTION_LABEL[log.action] || log.action}
                </div>
                <div className="text-[11px] text-[#64748B] tabular-nums mt-0.5">
                  {formatVNTime(log.created_at)}
                </div>
                <div className="text-[11px] text-[#475569] mt-1 line-clamp-2">{log.note}</div>
              </div>
            ))
          ) : (
            <div className="text-xs text-[#64748B]">Chưa có mốc sự kiện.</div>
          )}
        </div>
      </div>
    </div>
  );
}
