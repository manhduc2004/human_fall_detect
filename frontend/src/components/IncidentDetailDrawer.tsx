import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AUDIT_ACTION_LABEL, STAGE1_BADGE, WORKFLOW_BADGE } from '../constants/status';
import { useTelecare } from '../context/TelecareContext';
import { buildMediaUrl } from '../services/apiClient';
import type { IncidentAuditLogRecord } from '../types/telecare';
import { formatStreamOffset, formatVNDateTime } from '../utils/format';
import { StatusBadge } from './StatusBadge';

export function IncidentDetailDrawer() {
  const {
    view,
    room,
    bed,
    drawerIncidentId,
    setDrawerIncidentId,
    getUserName,
    loadIncidentAuditLogs,
  } = useTelecare();

  const [loadedAudits, setLoadedAudits] = useState<IncidentAuditLogRecord[] | null>(null);

  useEffect(() => {
    if (!drawerIncidentId) return;
    let active = true;
    loadIncidentAuditLogs(drawerIncidentId)
      .then((logs) => {
        if (active) setLoadedAudits(logs);
      })
      .catch(() => {
        if (active) setLoadedAudits(null);
      });
    return () => {
      active = false;
    };
  }, [drawerIncidentId, loadIncidentAuditLogs]);

  if (!drawerIncidentId) return null;
  const drawerInc = view.incidents.find((i) => i.incident_id === drawerIncidentId);
  if (!drawerInc) return null;

  const sourceAudits =
    loadedAudits ?? view.incident_audit_logs.filter((a) => a.incident_id === drawerInc.incident_id);
  const drawerAudits = [...sourceAudits].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  const snapshotSrc = buildMediaUrl(drawerInc.snapshot_url || drawerInc.snapshot_path);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex justify-end"
      onClick={() => setDrawerIncidentId(null)}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white w-full max-w-xl h-full shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#DCE4EC] bg-slate-50 flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[#0F172A]">{drawerInc.incident_id}</h3>
              <StatusBadge meta={WORKFLOW_BADGE[drawerInc.workflow_status]} />
            </div>
            <div className="text-xs text-[#64748B] tabular-nums mt-0.5">
              {formatVNDateTime(drawerInc.detected_at)} ·{' '}
              {formatStreamOffset(drawerInc.stream_timestamp_ms / 1000)} · {room.room_name} ·{' '}
              {bed.bed_label}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerIncidentId(null)}
            className="p-1.5 rounded-lg hover:bg-slate-200 text-[#475569]"
            aria-label="Đóng chi tiết sự cố"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          {snapshotSrc && (
            <div className="rounded-xl overflow-hidden border border-[#DCE4EC] bg-[#0F172A]">
              <img src={snapshotSrc} alt="Snapshot sự cố" className="w-full block" />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-[#DCE4EC]">
              <div className="text-[#64748B]">Stage 1</div>
              <div className="mt-1">
                <StatusBadge
                  meta={STAGE1_BADGE[drawerInc.stage1_status] || STAGE1_BADGE.FALL_CONFIRMED}
                />
              </div>
              {drawerInc.rf_score != null && (
                <div className="mt-1 text-[11px] text-[#475569] tabular-nums">
                  Điểm RF: {Math.round(drawerInc.rf_score * 100)}%
                </div>
              )}
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-[#DCE4EC]">
              <div className="text-[#64748B]">Bề mặt Stage 2</div>
              <div className="font-semibold text-[#0F172A] mt-1">
                {drawerInc.stage2_status === 'PENDING_ANALYSIS'
                  ? 'Đang phân tích bề mặt...'
                  : drawerInc.stage2_status === 'COMPLETED' && drawerInc.surface_label
                    ? `${drawerInc.surface_label}${drawerInc.surface_confidence != null ? ` (${Math.round(drawerInc.surface_confidence * 100)}%)` : ''}`
                    : 'Chưa xác định bề mặt'}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-amber-50 border border-[#FDE68A] text-xs text-[#92400E]">
            AI chỉ hỗ trợ phát hiện và cảnh báo — không chẩn đoán chấn thương hay ra y lệnh.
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
            <div className="text-xs font-bold text-[#0F172A] uppercase mb-2">
              Nhật ký kiểm toán (incident_audit_logs)
            </div>
            <div className="border border-[#DCE4EC] rounded-xl divide-y divide-slate-100">
              {drawerAudits.map((a) => (
                <div key={a.audit_id} className="p-3 text-xs">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>{AUDIT_ACTION_LABEL[a.action] || a.action}</span>
                    <span className="tabular-nums text-[#64748B] font-normal">
                      {formatVNDateTime(a.created_at)}
                    </span>
                  </div>
                  <div className="text-[#475569] mt-0.5">
                    {a.actor_name || getUserName(a.actor_id)} ({a.actor_role_snapshot}) — {a.note}
                  </div>
                </div>
              ))}
              {drawerAudits.length === 0 && (
                <div className="p-3 text-xs text-[#64748B]">Chưa có nhật ký kiểm toán.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
