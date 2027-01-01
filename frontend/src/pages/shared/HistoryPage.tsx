import { useMemo, useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { formatVNDateTime } from '../../utils/format';

export function HistoryPage() {
  const { view, getUserName, setDrawerIncidentId } = useTelecare();
  const [scope, setScope] = useState<'CLOSED' | 'ALL'>('CLOSED');

  const items = useMemo(() => {
    const list =
      scope === 'CLOSED'
        ? view.incidents.filter((i) => ['RESOLVED', 'FALSE_ALARM'].includes(i.workflow_status))
        : view.incidents;
    return [...list].sort(
      (a, b) => new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime(),
    );
  }, [view.incidents, scope]);

  return (
    <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
      <div className="px-5 py-3.5 border-b border-[#DCE4EC] flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-bold text-base text-[#0F172A]">
            Lịch sử sự cố &amp; Nhật ký kiểm toán ({items.length})
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tra cứu các ca đã đóng (RESOLVED) và báo nhầm (FALSE_ALARM) kèm người thao tác
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScope('CLOSED')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              scope === 'CLOSED'
                ? 'bg-[#0E7490] text-white'
                : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
            }`}
          >
            Đã đóng &amp; Báo nhầm
          </button>
          <button
            type="button"
            onClick={() => setScope('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              scope === 'ALL'
                ? 'bg-[#0E7490] text-white'
                : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
            }`}
          >
            Tất cả ({view.incidents.length})
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[740px]">
          <thead className="bg-slate-50 text-xs text-[#475569] uppercase border-b border-[#DCE4EC]">
            <tr>
              <th className="text-left px-4 py-3">Mã sự cố</th>
              <th className="text-left px-4 py-3">Phát hiện</th>
              <th className="text-left px-4 py-3">Trạng thái</th>
              <th className="text-left px-4 py-3">Người đóng / xử lý</th>
              <th className="text-left px-4 py-3">Ghi chú / Lý do</th>
              <th className="text-right px-4 py-3">Audit trail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((inc) => (
              <tr key={inc.incident_id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-semibold text-[#0F172A]">{inc.incident_id}</td>
                <td className="px-4 py-3 text-xs tabular-nums text-[#475569]">
                  {formatVNDateTime(inc.detected_at)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge meta={WORKFLOW_BADGE[inc.workflow_status]} />
                </td>
                <td className="px-4 py-3 text-xs text-[#475569]">
                  {inc.resolved_by
                    ? getUserName(inc.resolved_by)
                    : inc.acknowledged_by
                      ? getUserName(inc.acknowledged_by)
                      : '—'}
                </td>
                <td className="px-4 py-3 text-xs text-[#475569] max-w-xs truncate">
                  {inc.false_alarm_reason
                    ? `Báo nhầm: ${inc.false_alarm_reason}`
                    : inc.nurse_note || '—'}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => setDrawerIncidentId(inc.incident_id)}
                    className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-xs font-semibold text-[#0E7490]"
                  >
                    Xem audit log
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center py-8 text-xs text-[#64748B]">
                  Chưa có sự cố nào trong lịch sử.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
