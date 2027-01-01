import { useNavigate } from 'react-router-dom';
import { ArrowRight, BedDouble } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { CAMERA_BADGE } from '../../constants/status';
import { useTelecare } from '../../context/TelecareContext';
import { formatVNDateTime } from '../../utils/format';

export function NurseOverviewPage() {
  const navigate = useNavigate();
  const { view, room, bed, camera, pendingCount, openOrdersCount } = useTelecare();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
          <div className="text-xs font-semibold text-[#64748B]">Cảnh báo chờ xử lý (PENDING)</div>
          <div
            className={`text-3xl font-bold mt-1 tabular-nums ${
              pendingCount > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
            }`}
          >
            {pendingCount}
          </div>
          <div className="text-xs text-[#475569] mt-1">Đang chờ Điều dưỡng xác minh</div>
        </div>

        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
          <div className="text-xs font-semibold text-[#64748B]">Y lệnh mới / đang thực hiện</div>
          <div className="text-3xl font-bold mt-1 tabular-nums text-[#0E7490]">
            {openOrdersCount}
          </div>
          <div className="text-xs text-[#475569] mt-1">Cần cập nhật thực hiện từ Bác sĩ</div>
        </div>

        <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm">
          <div className="text-xs font-semibold text-[#64748B]">Tổng sự cố đã ghi nhận</div>
          <div className="text-3xl font-bold mt-1 tabular-nums text-[#0F172A]">
            {view.incidents.length}
          </div>
          <div className="text-xs text-[#475569] mt-1">Đồng bộ bền vững theo phiên trực</div>
        </div>
      </div>

      {/* Single Room / Bed Card (MVP scope: 1 room, 1 bed, 1 camera) */}
      <div className="bg-white border border-[#DCE4EC] rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <BedDouble className="w-5 h-5 text-[#0E7490]" />
            <h3 className="text-base font-bold text-[#0F172A]">
              {room.room_name} ({room.room_code}) · {bed.bed_label} ({bed.bed_code} — Đang có bệnh
              nhân)
            </h3>
            <StatusBadge meta={CAMERA_BADGE[camera.status]} />
          </div>
          <p className="text-sm text-[#475569]">
            {room.building} · {room.floor} · {room.department} · Camera:{' '}
            <strong>{camera.camera_code}</strong>
          </p>
          <p className="text-xs text-[#64748B] tabular-nums">
            Cập nhật heartbeat cuối: {formatVNDateTime(camera.last_heartbeat_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/nurse/monitor')}
          className="px-4 py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0 transition"
        >
          <span>Mở Giám sát bệnh nhân</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
