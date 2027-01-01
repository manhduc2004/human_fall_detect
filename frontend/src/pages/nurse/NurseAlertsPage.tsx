import { useEffect, useMemo, useState } from 'react';
import { Clock, Search, ServerCrash, VideoOff } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { CAMERA_BADGE, STAGE1_BADGE, WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import type { WorkflowStatus } from '../../types/telecare';
import { formatVNDateTime } from '../../utils/format';

function formatWait(detectedAt: string, nowMs: number): string {
  const sec = Math.max(0, Math.floor((nowMs - new Date(detectedAt).getTime()) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const WORKFLOW_PRIORITY_ORDER: Record<WorkflowStatus, number> = {
  PENDING: 0,
  ACKNOWLEDGED: 1,
  ESCALATED: 2,
  ORDER_ISSUED: 3,
  RESOLVED: 4,
  FALSE_ALARM: 5,
};

export function NurseAlertsPage() {
  const { view, camera, stage1Status, wsConnected, setDrawerIncidentId } = useTelecare();
  const [alertTab, setAlertTab] = useState<'FALL' | 'SYSTEM'>('FALL');
  const [filter, setFilter] = useState<'ALL' | WorkflowStatus>('ALL');
  const [search, setSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const systemIssues = useMemo(() => {
    const items: Array<{ id: string; title: string; detail: string; level: 'ERROR' | 'WARN' }> = [];
    if (camera.status === 'OFFLINE') {
      items.push({
        id: 'cam-offline',
        title: `Camera ${camera.camera_code} chưa bật / mất kết nối`,
        detail: `Cập nhật cuối: ${formatVNDateTime(camera.last_heartbeat_at)}. Vui lòng bật camera hoặc kiểm tra nguồn.`,
        level: 'ERROR',
      });
    } else if (camera.status === 'RECONNECTING') {
      items.push({
        id: 'cam-reconn',
        title: `Camera ${camera.camera_code} đang kết nối lại`,
        detail: 'Tín hiệu hình ảnh tạm gián đoạn — vui lòng quan sát trực tiếp bệnh nhân.',
        level: 'WARN',
      });
    }
    if (stage1Status === 'TIMEOUT' || stage1Status === 'MODEL_UNAVAILABLE') {
      items.push({
        id: 'ai-s1',
        title: 'Cảnh báo AI Stage 1 tạm gián đoạn',
        detail: `Trạng thái hiện tại: ${STAGE1_BADGE[stage1Status].label}.`,
        level: 'WARN',
      });
    }
    if (!wsConnected) {
      items.push({
        id: 'ws-down',
        title: 'Mất kết nối đồng bộ thời gian thực (WebSocket)',
        detail: 'Trình duyệt đang tự động thử kết nối lại tới backend.',
        level: 'ERROR',
      });
    }
    return items;
  }, [camera, stage1Status, wsConnected]);

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return view.incidents
      .filter((i) => {
        const matchStatus = filter === 'ALL' || i.workflow_status === filter;
        const matchQ =
          !q ||
          i.incident_id.toLowerCase().includes(q) ||
          (i.surface_label || '').toLowerCase().includes(q) ||
          (i.false_alarm_reason || '').toLowerCase().includes(q) ||
          i.nurse_note.toLowerCase().includes(q);
        return matchStatus && matchQ;
      })
      .sort((a, b) => {
        const pDiff =
          WORKFLOW_PRIORITY_ORDER[a.workflow_status] - WORKFLOW_PRIORITY_ORDER[b.workflow_status];
        if (pDiff !== 0) return pDiff;
        return new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime();
      });
  }, [view.incidents, filter, search]);

  return (
    <div className="bg-white border border-[#DCE4EC] rounded-2xl shadow-sm overflow-hidden">
      <div className="p-4 border-b border-[#DCE4EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAlertTab('FALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              alertTab === 'FALL'
                ? 'bg-[#0E7490] text-white'
                : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
            }`}
          >
            Cảnh báo ngã AI ({filteredAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setAlertTab('SYSTEM')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              alertTab === 'SYSTEM'
                ? 'bg-[#D97706] text-white'
                : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
            }`}
          >
            Lỗi hệ thống / Camera ({systemIssues.length})
          </button>
        </div>
        {alertTab === 'FALL' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã sự cố, bề mặt..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[#DCE4EC] text-xs outline-none focus:border-[#0E7490]"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'ALL' | WorkflowStatus)}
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
        )}
      </div>

      {alertTab === 'SYSTEM' ? (
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[#475569] pb-2 border-b border-[#DCE4EC]">
            <span>Trạng thái thiết bị: {camera.camera_code}</span>
            <StatusBadge meta={CAMERA_BADGE[camera.status]} />
          </div>
          {systemIssues.length > 0 ? (
            systemIssues.map((issue) => (
              <div
                key={issue.id}
                className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                  issue.level === 'ERROR'
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                }`}
              >
                {issue.level === 'ERROR' ? (
                  <VideoOff className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <ServerCrash className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="text-xs space-y-0.5">
                  <div className="font-bold">{issue.title}</div>
                  <div className="opacity-90">{issue.detail}</div>
                </div>
              </div>
            ))
          ) : (
            <div className="py-8 text-center text-xs text-[#15803D] font-medium">
              Camera, Stage 1 AI và kết nối WebSocket đều hoạt động ổn định.
            </div>
          )}
        </div>
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[780px]">
          <thead className="bg-slate-50 text-xs text-[#475569] uppercase border-b border-[#DCE4EC]">
            <tr>
              <th className="text-left px-4 py-3">Sự cố</th>
              <th className="text-left px-4 py-3">Thời điểm</th>
              <th className="text-left px-4 py-3">Chờ xử lý</th>
              <th className="text-left px-4 py-3">Stage 1</th>
              <th className="text-left px-4 py-3">Bề mặt Stage 2</th>
              <th className="text-left px-4 py-3">Trạng thái</th>
              <th className="text-right px-4 py-3">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredAlerts.map((inc) => (
              <tr
                key={inc.incident_id}
                className="hover:bg-slate-50 cursor-pointer"
                onClick={() => setDrawerIncidentId(inc.incident_id)}
              >
                <td className="px-4 py-3 font-semibold text-[#0F172A] font-mono text-xs" title={inc.incident_id}>
                  {inc.incident_id.slice(0, 8)}
                </td>
                <td className="px-4 py-3 text-xs tabular-nums text-[#475569]">
                  {formatVNDateTime(inc.detected_at)}
                </td>
                <td className="px-4 py-3 text-xs tabular-nums">
                  {['RESOLVED', 'FALSE_ALARM'].includes(inc.workflow_status) ? (
                    <span className="text-[#64748B]">—</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#DC2626]">
                      <Clock className="w-3 h-3" />
                      {formatWait(inc.detected_at, nowMs)}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    meta={STAGE1_BADGE[inc.stage1_status] || STAGE1_BADGE.FALL_CONFIRMED}
                  />
                </td>
                <td className="px-4 py-3 text-xs">
                  {inc.stage2_status === 'PENDING_ANALYSIS' ? (
                    <span className="text-[#D97706] font-semibold">Đang phân tích bề mặt...</span>
                  ) : inc.stage2_status === 'COMPLETED' && inc.surface_label ? (
                    <span>
                      {inc.surface_label}
                      {inc.surface_confidence != null
                        ? ` (${Math.round(inc.surface_confidence * 100)}%)`
                        : ''}
                    </span>
                  ) : (
                    'Chưa xác định bề mặt'
                  )}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge meta={WORKFLOW_BADGE[inc.workflow_status]} />
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-xs font-semibold text-[#0E7490]"
                  >
                    Xem chi tiết
                  </button>
                </td>
              </tr>
            ))}
            {filteredAlerts.length === 0 && (
              <tr>
                <td colSpan={7} className="text-center py-8 text-xs text-[#64748B]">
                  Không có sự cố phù hợp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
