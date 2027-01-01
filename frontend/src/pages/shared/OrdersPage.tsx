import { useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { ORDER_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { formatVNDateTime } from '../../utils/format';

export function OrdersPage() {
  const {
    view,
    currentUser,
    getUserName,
    nurseStartOrder,
    nurseCompleteOrderAndResolve,
    doctorAppendOrderNote,
    doctorCancelOrder,
  } = useTelecare();

  const [executionNotes, setExecutionNotes] = useState<Record<string, string>>({});
  const [doctorExtraNotes, setDoctorExtraNotes] = useState<Record<string, string>>({});
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);

  const isNurse = currentUser?.role === 'NURSE';

  const handleAppendNote = (orderId: string) => {
    const text = (doctorExtraNotes[orderId] || '').trim();
    if (!text) return;
    doctorAppendOrderNote(orderId, text);
    setDoctorExtraNotes((prev) => ({ ...prev, [orderId]: '' }));
  };

  return (
    <div className="space-y-3">
      <div className="bg-white border border-[#DCE4EC] rounded-2xl px-5 py-3.5 shadow-sm flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-base font-bold text-[#0F172A]">
          Y lệnh / Ghi chú ({view.doctor_orders.length})
        </h2>
        <span className="text-xs text-[#64748B]">
          Đồng bộ tức thời giữa Điều dưỡng &amp; Bác sĩ qua kho lưu trữ phiên
        </span>
      </div>

      {view.doctor_orders.map((ord) => (
        <div
          key={ord.order_id}
          className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm space-y-3"
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-[#0F172A]">
                  {ord.order_id} · Sự cố {ord.incident_id}
                </span>
                <StatusBadge meta={ORDER_BADGE[ord.status]} />
              </div>
              <div className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                Bác sĩ: {ord.doctor_name || getUserName(ord.doctor_id)} · Tạo lúc{' '}
                {formatVNDateTime(ord.created_at)}
              </div>
            </div>

            {!isNurse && ['ISSUED', 'IN_PROGRESS'].includes(ord.status) && (
              <button
                type="button"
                onClick={() => setCancelOrderId(ord.order_id)}
                className="px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold hover:bg-red-100 transition"
              >
                Hủy y lệnh (CANCELLED)
              </button>
            )}
          </div>

          {ord.assessment_note && (
            <div className="text-xs bg-slate-50 border border-[#DCE4EC] rounded-lg p-3 whitespace-pre-line">
              <strong>Đánh giá lâm sàng:</strong> {ord.assessment_note}
            </div>
          )}

          <div className="text-sm bg-[#ECFEFF]/55 border border-[#A5F3FC] rounded-lg p-3">
            <strong className="text-[#0E7490]">Nội dung y lệnh:</strong> {ord.order_content}
          </div>

          {/* NURSE EXECUTION CONTROLS */}
          {isNurse && ['ISSUED', 'IN_PROGRESS'].includes(ord.status) && (
            <div className="pt-2 border-t border-[#DCE4EC] flex flex-col sm:flex-row gap-2">
              <input
                value={executionNotes[ord.order_id] || ''}
                onChange={(e) =>
                  setExecutionNotes((prev) => ({ ...prev, [ord.order_id]: e.target.value }))
                }
                placeholder="Ghi chú thực hiện y lệnh (execution_note)..."
                className="flex-1 px-3 py-2 rounded-lg border border-[#DCE4EC] text-xs outline-none focus:border-[#0E7490]"
              />
              {ord.status === 'ISSUED' && (
                <button
                  type="button"
                  onClick={() => nurseStartOrder(ord.order_id)}
                  className="px-3 py-2 rounded-lg bg-[#D97706] hover:bg-amber-700 text-white text-xs font-semibold shrink-0 transition"
                >
                  Bắt đầu thực hiện
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  nurseCompleteOrderAndResolve(ord, executionNotes[ord.order_id] || '')
                }
                className="px-3.5 py-2 rounded-lg bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold shrink-0 transition"
              >
                Hoàn tất / Đóng sự cố
              </button>
            </div>
          )}

          {/* DOCTOR SUPPLEMENTAL NOTE CONTROL */}
          {!isNurse && ['ISSUED', 'IN_PROGRESS'].includes(ord.status) && (
            <div className="pt-2 border-t border-[#DCE4EC] flex flex-col sm:flex-row gap-2">
              <input
                value={doctorExtraNotes[ord.order_id] || ''}
                onChange={(e) =>
                  setDoctorExtraNotes((prev) => ({ ...prev, [ord.order_id]: e.target.value }))
                }
                placeholder="Bổ sung ghi chú theo dõi cho Điều dưỡng..."
                className="flex-1 px-3 py-2 rounded-lg border border-[#DCE4EC] text-xs outline-none focus:border-[#0E7490]"
              />
              <button
                type="button"
                onClick={() => handleAppendNote(ord.order_id)}
                disabled={!(doctorExtraNotes[ord.order_id] || '').trim()}
                className="px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-45 text-white text-xs font-semibold shrink-0 transition"
              >
                Bổ sung ghi chú
              </button>
            </div>
          )}

          {ord.status === 'COMPLETED' && (
            <div className="text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
              ✓ Thực hiện bởi{' '}
              <strong>{ord.executed_by_nurse_name || getUserName(ord.executed_by_nurse_id)}</strong>{' '}
              lúc{' '}
              <span className="tabular-nums">{formatVNDateTime(ord.executed_at)}</span> —{' '}
              {ord.execution_note}
            </div>
          )}
        </div>
      ))}

      {view.doctor_orders.length === 0 && (
        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-8 text-center text-xs text-[#64748B]">
          Chưa có y lệnh nào.
        </div>
      )}

      {cancelOrderId && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => setCancelOrderId(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE4EC] shadow-xl max-w-md w-full p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[#0F172A]">Xác nhận hủy y lệnh</h3>
            <p className="text-sm text-[#475569]">
              Bạn chắc chắn muốn hủy y lệnh <strong className="font-mono text-xs">{cancelOrderId.slice(0, 8)}</strong>? Trạng thái sẽ chuyển sang <strong>CANCELLED</strong> và lưu nhật ký.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelOrderId(null)}
                className="px-3.5 py-2 rounded-lg border border-[#DCE4EC] text-xs font-semibold text-[#475569] hover:bg-slate-50"
              >
                Không hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  void doctorCancelOrder(cancelOrderId);
                  setCancelOrderId(null);
                }}
                className="px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold"
              >
                Xác nhận hủy y lệnh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
