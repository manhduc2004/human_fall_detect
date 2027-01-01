import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Info, Phone } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { FALL_RISK_LABEL, ORDER_BADGE, WORKFLOW_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { formatVNDate, formatVNDateTime } from '../../utils/format';

export function PatientProfilePage() {
  const { id } = useParams<{ id: string }>();
  const {
    view,
    room,
    bed,
    camera,
    patient,
    primaryDoctor,
    assignedNurse,
    getUserName,
    setDrawerIncidentId,
    loadPatientDetail,
  } = useTelecare();

  useEffect(() => {
    void loadPatientDetail(id || 'PT-001').catch(() => {});
  }, [id, loadPatientDetail]);

  if (id && id !== patient.patient_code && id !== patient.patient_id) {
    return (
      <div className="bg-white border border-[#DCE4EC] rounded-2xl p-8 text-center text-sm text-[#64748B]">
        Không tìm thấy hồ sơ bệnh nhân <strong className="text-[#0F172A]">{id}</strong> trong phạm
        vi Stage 3 MVP (chỉ có bệnh nhân {patient.patient_code}).
      </div>
    );
  }

  const riskMeta = FALL_RISK_LABEL[patient.fall_risk_level];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3 flex-wrap pb-4 border-b border-[#DCE4EC]">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">
              {patient.patient_code} · {patient.full_name}
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {room.building} · {room.floor} · {room.department} · {room.room_name} ·{' '}
              {bed.bed_label}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
            <Info className="w-3 h-3" />
            Dữ liệu demo
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-4 text-sm">
          <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
            <div className="text-xs text-[#64748B]">Ngày sinh / Giới tính</div>
            <div className="font-semibold mt-0.5 tabular-nums">
              {formatVNDate(patient.dob)} (78 tuổi) · {patient.gender}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
            <div className="text-xs text-[#64748B]">Nguy cơ té ngã</div>
            <div className={`font-bold mt-0.5 ${riskMeta.colorClass}`}>
              {riskMeta.label} ({patient.fall_risk_level})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
            <div className="text-xs text-[#64748B]">Liên hệ người nhà</div>
            <div className="font-semibold mt-0.5 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#0E7490] shrink-0" />
              <span>
                {patient.emergency_contact_name} · {patient.emergency_contact_phone}
              </span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
            <div className="text-xs text-[#64748B]">Bác sĩ chính phụ trách</div>
            <div className="font-semibold mt-0.5">
              {primaryDoctor?.full_name} (Máy lẻ {primaryDoctor?.internal_ext})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
            <div className="text-xs text-[#64748B]">Điều dưỡng phụ trách ca</div>
            <div className="font-semibold mt-0.5">
              {assignedNurse?.full_name} ({view.care_assignments[0]?.shift_code || 'CA-SANG'})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-[#DCE4EC]">
            <div className="text-xs text-[#64748B]">Giường / Camera giám sát</div>
            <div className="font-semibold mt-0.5">
              {bed.bed_code} · {camera.camera_code}
            </div>
          </div>
        </div>

        <div className="mt-4 p-4 rounded-xl bg-[#ECFEFF]/60 border border-[#A5F3FC]">
          <div className="text-xs font-bold text-[#0E7490] uppercase mb-1">
            Tóm tắt y khoa (medical_summary — chỉ hiển thị trong hồ sơ)
          </div>
          <p className="text-sm text-[#0F172A] leading-relaxed">{patient.medical_summary}</p>
        </div>
      </div>

      {/* Incident History */}
      <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-[#DCE4EC] font-bold text-sm">
          Tiền sử sự cố té ngã ({view.incidents.length})
        </div>
        <div className="divide-y divide-slate-100">
          {view.incidents.map((inc) => (
            <div
              key={inc.incident_id}
              className="px-5 py-3 flex items-center justify-between gap-3 flex-wrap text-sm hover:bg-slate-50"
            >
              <div>
                <div className="font-semibold">
                  {inc.incident_id}{' '}
                  <span className="text-xs text-[#64748B] font-normal tabular-nums">
                    · {formatVNDateTime(inc.detected_at)}
                  </span>
                </div>
                <div className="text-xs text-[#475569]">
                  {inc.false_alarm_reason
                    ? `Báo nhầm: ${inc.false_alarm_reason}`
                    : inc.nurse_note || inc.gate_reason}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge meta={WORKFLOW_BADGE[inc.workflow_status]} />
                <button
                  type="button"
                  onClick={() => setDrawerIncidentId(inc.incident_id)}
                  className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-xs font-semibold text-[#0E7490]"
                >
                  Chi tiết
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Doctor Order Chain */}
      <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-[#DCE4EC] font-bold text-sm">
          Chuỗi y lệnh liên quan ({view.doctor_orders.length})
        </div>
        <div className="divide-y divide-slate-100">
          {view.doctor_orders.map((ord) => (
            <div key={ord.order_id} className="px-5 py-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-sm text-[#0F172A]">
                  {ord.order_id} · Sự cố {ord.incident_id}
                </span>
                <StatusBadge meta={ORDER_BADGE[ord.status]} />
              </div>
              <div className="text-[#64748B] tabular-nums">
                {getUserName(ord.doctor_id)} · {formatVNDateTime(ord.created_at)}
              </div>
              <div className="text-[#0F172A]">{ord.order_content}</div>
              {ord.execution_note && (
                <div className="text-[#15803D]">
                  Thực hiện ({getUserName(ord.executed_by_nurse_id)}): {ord.execution_note}
                </div>
              )}
            </div>
          ))}
          {view.doctor_orders.length === 0 && (
            <div className="px-5 py-6 text-center text-xs text-[#64748B]">
              Chưa có y lệnh nào được ban hành.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
