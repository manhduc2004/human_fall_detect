import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { STAGE1_BADGE, WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import type { WorkflowStatus } from '../../types/telecare';
import { formatVNDateTime } from '../../utils/format';

const WORKFLOW_PRIORITY_ORDER: Record<WorkflowStatus, number> = {
  PENDING: 0,
  ACKNOWLEDGED: 1,
  ESCALATED: 2,
  ORDER_ISSUED: 3,
  RESOLVED: 4,
  FALSE_ALARM: 5,
};

export function NurseAlertsPage() {
  const { view, setDrawerIncidentId } = useTelecare();
  const [filter, setFilter] = useState<'ALL' | WorkflowStatus>('ALL');
  const [search, setSearch] = useState('');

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
      <div className="p-4 border-b border-[#DCE4EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A]">
          Trung tâm cảnh báo ({filteredAlerts.length})
        </h2>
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
              <tr
                key={inc.incident_id}
                className="hover:bg-slate-50 cursor-pointer"
                onClick={() => setDrawerIncidentId(inc.incident_id)}
              >
                <td className="px-4 py-3 font-semibold text-[#0F172A]">{inc.incident_id}</td>
                <td className="px-4 py-3 text-xs tabular-nums text-[#475569]">
                  {formatVNDateTime(inc.detected_at)}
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
                <td colSpan={6} className="text-center py-8 text-xs text-[#64748B]">
                  Không có sự cố phù hợp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
