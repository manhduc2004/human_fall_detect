import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTelecare } from '../../context/TelecareContext';

export function DoctorOverviewPage() {
  const navigate = useNavigate();
  const { view, escalatedCount } = useTelecare();

  const orderIssuedCount = view.incidents.filter((i) => i.workflow_status === 'ORDER_ISSUED').length;
  const resolvedCount = view.incidents.filter((i) => i.workflow_status === 'RESOLVED').length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
          <div className="text-xs font-semibold text-[#64748B]">Ca chờ đánh giá (ESCALATED)</div>
          <div
            className={`text-3xl font-bold mt-1 tabular-nums ${
              escalatedCount > 0 ? 'text-[#D97706]' : 'text-[#0F172A]'
            }`}
          >
            {escalatedCount}
          </div>
          <div className="text-xs text-[#475569] mt-1">Đang chờ Bác sĩ xem xét &amp; ra y lệnh</div>
        </div>

        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
          <div className="text-xs font-semibold text-[#64748B]">Đã ra y lệnh (ORDER_ISSUED)</div>
          <div className="text-3xl font-bold mt-1 tabular-nums text-[#0E7490]">
            {orderIssuedCount}
          </div>
          <div className="text-xs text-[#475569] mt-1">Đã chuyển Điều dưỡng thực hiện</div>
        </div>

        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
          <div className="text-xs font-semibold text-[#64748B]">Đã đóng sự cố (RESOLVED)</div>
          <div className="text-3xl font-bold mt-1 tabular-nums text-[#16A34A]">
            {resolvedCount}
          </div>
          <div className="text-xs text-[#475569] mt-1">Đã hoàn tất quy trình xử trí</div>
        </div>
      </div>

      <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h3 className="text-base font-bold text-[#0F172A]">
            Hàng đợi ca được chuyển từ Điều dưỡng
          </h3>
          <p className="text-xs text-[#475569] mt-1">
            Hiện có <strong>{escalatedCount}</strong> ca đang chờ Bác sĩ đánh giá và ban hành y lệnh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/doctor/cases')}
          className="px-4 py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-sm font-semibold inline-flex items-center gap-2 transition"
        >
          <span>Mở Ca cần đánh giá</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
