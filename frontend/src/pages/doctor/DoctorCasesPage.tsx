import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Info, Send, User } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { STAGE1_BADGE, WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { buildMediaUrl } from '../../services/apiClient';
import { formatStreamOffset, formatVNDateTime } from '../../utils/format';

export function DoctorCasesPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { view, room, bed, patient, assignedNurse, escalatedCount, doctorSubmitOrder } = useTelecare();

  const [queueTab, setQueueTab] = useState<'ESCALATED' | 'ALL_REVIEWED'>('ESCALATED');
  const [assessmentNote, setAssessmentNote] = useState('');
  const [orderContent, setOrderContent] = useState('');
  const [zoomOpen, setZoomOpen] = useState(false);

  const casesList = view.incidents.filter((i) =>
    queueTab === 'ESCALATED'
      ? i.workflow_status === 'ESCALATED'
      : ['ORDER_ISSUED', 'RESOLVED'].includes(i.workflow_status),
  );

  const selectedCase =
    (id ? view.incidents.find((i) => i.incident_id === id) : null) || casesList[0] || null;

  const handleSubmit = async () => {
    if (!selectedCase) return;
    const ok = await doctorSubmitOrder(selectedCase.incident_id, assessmentNote, orderContent);
    if (ok) {
      setAssessmentNote('');
      setOrderContent('');
    }
  };

  const snapshotSrc = selectedCase
    ? buildMediaUrl(selectedCase.snapshot_url || selectedCase.snapshot_path)
    : null;

  return (
    <div className="space-y-4">
      {/* Queue Filter Bar */}
      <div className="bg-white border border-[#DCE4EC] rounded-2xl px-4 py-3 shadow-sm flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setQueueTab('ESCALATED');
              if (id) navigate('/doctor/cases');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              queueTab === 'ESCALATED'
                ? 'bg-[#0E7490] text-white'
                : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
            }`}
          >
            Ca chờ đánh giá ({escalatedCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setQueueTab('ALL_REVIEWED');
              if (id) navigate('/doctor/cases');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              queueTab === 'ALL_REVIEWED'
                ? 'bg-[#0E7490] text-white'
                : 'bg-slate-100 text-[#475569] hover:bg-slate-200'
            }`}
          >
            Đã kê y lệnh / Đã đóng
          </button>
        </div>
        <span className="text-xs text-[#64748B]">
          AI không chẩn đoán chấn thương — Bác sĩ quyết định chuyên môn.
        </span>
      </div>

      {/* Case Selector Strip when multiple cases exist */}
      {casesList.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {casesList.map((c) => {
            const active = selectedCase?.incident_id === c.incident_id;
            return (
              <button
                key={c.incident_id}
                type="button"
                onClick={() => navigate(`/doctor/cases/${c.incident_id}`)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-[#ECFEFF] border-[#0E7490] text-[#0E7490]'
                    : 'bg-white border-[#DCE4EC] text-[#475569] hover:bg-slate-50'
                }`}
              >
                {c.incident_id} ·{' '}
                <span className="tabular-nums font-normal">{formatVNDateTime(c.detected_at)}</span>
              </button>
            );
          })}
        </div>
      )}

      {selectedCase ? (
        <div className="space-y-4">
          {/* Case Header Banner */}
          <div className="bg-white border border-[#DCE4EC] rounded-2xl px-5 py-3.5 shadow-sm flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-sm font-bold text-[#0F172A]">
                {room.room_name} · {bed.bed_label} · Sự cố {selectedCase.incident_id}
              </span>
              <StatusBadge meta={WORKFLOW_BADGE[selectedCase.workflow_status]} />
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
              <Info className="w-3 h-3" />
              Dữ liệu demo
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT: Snapshot + AI Result (reference) + Nurse Handover Note */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-[#DCE4EC] text-xs font-bold text-[#0F172A]">
                  Ảnh snapshot sự kiện ({selectedCase.incident_id})
                </div>
                {snapshotSrc ? (
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    className="w-full block bg-[#0F172A] hover:opacity-95 transition"
                    title="Bấm để phóng to ảnh bằng chứng"
                  >
                    <img
                      src={snapshotSrc}
                      alt="Snapshot sự kiện"
                      className="w-full block bg-[#0F172A]"
                    />
                  </button>
                ) : (
                  <div className="p-8 text-center text-xs text-[#64748B]">
                    Không có ảnh snapshot.
                  </div>
                )}
              </div>

              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 text-sm space-y-1.5">
                <div className="font-bold text-[#D97706]">Kết quả AI (tham khảo)</div>
                <div className="text-xs text-[#0F172A]">
                  <strong>Stage 1:</strong>{' '}
                  {STAGE1_BADGE[selectedCase.stage1_status]?.label} ·{' '}
                  <span className="tabular-nums">
                    {formatVNDateTime(selectedCase.detected_at)} (
                    {formatStreamOffset(selectedCase.stream_timestamp_ms / 1000)})
                  </span>
                </div>
                <div className="text-xs text-[#0F172A]">
                  <strong>Stage 2 (Bề mặt):</strong>{' '}
                  {selectedCase.stage2_status === 'COMPLETED' && selectedCase.surface_label
                    ? `${selectedCase.surface_label}${
                        selectedCase.surface_confidence != null
                          ? ` (${Math.round(selectedCase.surface_confidence * 100)}%)`
                          : ''
                      }`
                    : selectedCase.stage2_status === 'PENDING_ANALYSIS'
                      ? 'Đang phân tích bề mặt...'
                      : 'Chưa xác định bề mặt'}
                </div>
              </div>

              <div className="bg-white border border-[#DCE4EC] rounded-2xl p-4 text-sm">
                <div className="font-bold text-[#0F172A] mb-1">Ghi chú Điều dưỡng bàn giao</div>
                <p className="text-xs text-[#475569] leading-relaxed">
                  {selectedCase.nurse_note || 'Không có ghi chú thêm.'}
                </p>
              </div>
            </div>

            {/* RIGHT: Patient Summary + Assessment & Order Form */}
            <div className="lg:col-span-6 space-y-4">
              <div className="bg-[#ECFEFF]/70 border border-[#A5F3FC] rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="font-bold text-sm text-[#0F172A]">
                    {patient.patient_code} · {patient.full_name} · 78 tuổi
                  </div>
                  <div className="text-xs text-[#475569] mt-1">
                    {room.building} · {room.floor} · {room.department} · {room.room_name} ·{' '}
                    {bed.bed_label} · Nguy cơ ngã: <strong className="text-[#DC2626]">Cao</strong>
                  </div>
                  {assignedNurse && (
                    <div className="text-xs text-[#475569] mt-0.5">
                      ĐD phụ trách: <strong>{assignedNurse.full_name}</strong>
                      {assignedNurse.internal_ext ? ` · Máy lẻ ${assignedNurse.internal_ext}` : ''}
                    </div>
                  )}
                </div>
                <Link
                  to={`/doctor/patients/${patient.patient_code}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#A5F3FC] text-[#0E7490] hover:bg-[#ECFEFF] text-xs font-semibold transition"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Xem hồ sơ chi tiết</span>
                </Link>
              </div>

              <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#0F172A]">
                    Đánh giá &amp; Y lệnh (<code className="font-mono text-xs">doctor_orders</code>)
                  </h3>
                  <StatusBadge meta={WORKFLOW_BADGE[selectedCase.workflow_status]} />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Đánh giá lâm sàng (assessment_note)
                  </label>
                  <textarea
                    rows={3}
                    value={assessmentNote}
                    onChange={(e) => setAssessmentNote(e.target.value)}
                    placeholder="Nhập nhận định lâm sàng sau khi xem ca..."
                    className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] text-sm outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Nội dung y lệnh * (order_content)
                  </label>
                  <textarea
                    rows={3}
                    value={orderContent}
                    onChange={(e) => setOrderContent(e.target.value)}
                    placeholder="Chỉ định theo dõi dấu hiệu sinh tồn / xử trí chăm sóc..."
                    className="w-full px-3 py-2 rounded-lg border border-[#DCE4EC] text-sm outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!orderContent.trim()}
                  className="w-full py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-45 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
                >
                  <Send className="w-4 h-4" />
                  <span>Gửi y lệnh cho Điều dưỡng</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-10 text-center text-sm text-[#64748B]">
          Hiện không có ca nào trong danh sách này.
        </div>
      )}

      {zoomOpen && snapshotSrc && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <img
            src={snapshotSrc}
            alt="Ảnh snapshot phóng to"
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl border border-slate-700"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
