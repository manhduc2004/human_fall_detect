import { useState } from 'react';
import { X } from 'lucide-react';
import { useTelecare } from '../context/TelecareContext';

export function FalseAlarmModal() {
  const { falseAlarmTargetId, closeFalseAlarmModal, submitFalseAlarm } = useTelecare();
  const [reason, setReason] = useState('');

  if (!falseAlarmTargetId) return null;

  const handleClose = () => {
    setReason('');
    closeFalseAlarmModal();
  };

  const handleConfirm = async () => {
    if (!reason.trim()) return;
    await submitFalseAlarm(reason);
    setReason('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="false-alarm-modal-title"
    >
      <div
        className="bg-white rounded-2xl border border-[#DCE4EC] shadow-xl max-w-md w-full p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 id="false-alarm-modal-title" className="text-base font-bold text-[#0F172A]">
            Đánh dấu báo nhầm
          </h3>
          <button
            type="button"
            onClick={handleClose}
            className="text-[#64748B] hover:text-[#0F172A]"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-[#475569]">
          Bắt buộc nhập lý do báo nhầm (<code className="font-mono">false_alarm_reason</code>) để
          lưu vào lịch sử kiểm toán.
        </p>
        <textarea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ví dụ: Bệnh nhân cúi xuống nhặt dép..."
          className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] text-sm outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20"
          autoFocus
        />
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            className="px-3.5 py-2 rounded-lg border border-[#DCE4EC] text-xs font-semibold text-[#475569] hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!reason.trim()}
            className="px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-45 text-white text-xs font-semibold transition"
          >
            Xác nhận báo nhầm
          </button>
        </div>
      </div>
    </div>
  );
}
