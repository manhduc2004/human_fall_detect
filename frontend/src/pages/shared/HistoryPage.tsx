import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { formatVNDateTime } from '../../utils/format';

export function HistoryPage() {
  const { view, currentUser, getUserName, setDrawerIncidentId, nurseResetDemoLogs } = useTelecare();
  const [scope, setScope] = useState<'CLOSED' | 'ALL'>('CLOSED');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clearing) setConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmOpen, clearing]);

  const handleConfirmReset = async () => {
    setClearing(true);
    try {
      await nurseResetDemoLogs();
      setConfirmOpen(false);
    } finally {
      setClearing(false);
    }
  };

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
          {currentUser?.role === 'NURSE' && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="ml-1 px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626] text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa log demo</span>
            </button>
          )}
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

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => {
            if (!clearing) setConfirmOpen(false);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE4EC] shadow-xl max-w-md w-full p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#0F172A]">
                Xác nhận xóa log dữ liệu demo
              </h3>
            </div>
            <p className="text-sm text-[#475569] leading-relaxed">
              Thao tác này sẽ xóa toàn bộ sự cố (<code className="text-xs">incidents</code>), y lệnh (
              <code className="text-xs">doctor_orders</code>), nhật ký kiểm toán (
              <code className="text-xs">incident_audit_logs</code>), log AI (
              <code className="text-xs">ai_pipeline_logs</code>) và ảnh snapshot đã tạo trong quá
              trình chạy thử.
            </p>
            <p className="text-xs text-[#64748B] bg-slate-50 border border-[#DCE4EC] rounded-lg px-3 py-2">
              Hệ thống vẫn giữ nguyên tài khoản người dùng (<code>users</code>), phòng (
              <code>ROOM-01</code>), giường (<code>BED-01</code>), camera (
              <code>CAM-P01-G01</code>) và hồ sơ bệnh nhân demo (<code>PT-001</code>).
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirmOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#DCE4EC] text-xs font-semibold text-[#475569] hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleConfirmReset()}
                className="px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearing ? 'Đang xóa...' : 'Xác nhận xóa log'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
