import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Bell,
  FileText,
  History,
  Home,
  Info,
  LogOut,
  Stethoscope,
  User,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CAMERA_BADGE, FALL_RISK_LABEL } from '../constants/status';
import { useTelecare } from '../context/TelecareContext';
import { formatVNTime } from '../utils/format';
import { FalseAlarmModal } from './FalseAlarmModal';
import { IncidentDetailDrawer } from './IncidentDetailDrawer';
import { StatusBadge } from './StatusBadge';
import { ToastContainer } from './ToastContainer';

interface MenuItem {
  path: string;
  label: string;
  Icon: LucideIcon;
  badge?: number | null;
  badgeTeal?: boolean;
}

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const {
    currentUser,
    room,
    bed,
    camera,
    patient,
    pendingCount,
    escalatedCount,
    openOrdersCount,
    soundEnabled,
    toggleSound,
    logout,
  } = useTelecare();

  if (!currentUser) return null;

  const isNurse = currentUser.role === 'NURSE';

  // Exact 6 items for NURSE, exact 5 items for DOCTOR — zero admin/tech menus
  const nurseMenus: MenuItem[] = [
    { path: '/nurse/overview', label: 'Tổng quan phòng', Icon: Home },
    { path: '/nurse/monitor', label: 'Giám sát bệnh nhân', Icon: Video, badge: pendingCount || null },
    { path: '/nurse/alerts', label: 'Trung tâm cảnh báo', Icon: Bell, badge: pendingCount || null },
    { path: `/nurse/patients/${patient.patient_code}`, label: 'Hồ sơ bệnh nhân', Icon: User },
    { path: '/nurse/history', label: 'Sự cố / Lịch sử', Icon: History },
    {
      path: '/nurse/orders',
      label: 'Y lệnh',
      Icon: FileText,
      badge: openOrdersCount || null,
      badgeTeal: true,
    },
  ];

  const doctorMenus: MenuItem[] = [
    { path: '/doctor/overview', label: 'Tổng quan ca được chuyển', Icon: Home },
    { path: '/doctor/cases', label: 'Ca cần đánh giá', Icon: Stethoscope, badge: escalatedCount || null },
    { path: `/doctor/patients/${patient.patient_code}`, label: 'Hồ sơ liên quan', Icon: User },
    { path: '/doctor/orders', label: 'Y lệnh / Ghi chú', Icon: FileText },
    { path: '/doctor/history', label: 'Lịch sử sự cố', Icon: History },
  ];

  const menus = isNurse ? nurseMenus : doctorMenus;
  const riskMeta = FALL_RISK_LABEL[patient.fall_risk_level];

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#0F172A] flex flex-col lg:flex-row">
      {/* SIDEBAR */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#DCE4EC] flex flex-col shrink-0">
        <div className="p-4 border-b border-[#DCE4EC]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0E7490] text-white flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm text-[#0F172A] truncate">AAL Telecare</div>
              <div className="text-[11px] font-semibold text-[#0E7490]">
                {isNurse ? 'ĐIỀU DƯỠNG' : 'BÁC SĨ'}
              </div>
            </div>
          </div>
        </div>

        <nav className="p-2.5 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible flex-1">
          {menus.map((m) => {
            const Icon = m.Icon;
            return (
              <NavLink
                key={m.path}
                to={m.path}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition shrink-0 ${
                    isActive
                      ? 'bg-[#0E7490] text-white shadow-sm'
                      : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{m.label}</span>
                    </span>
                    {m.badge ? (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white text-[#0E7490]'
                            : m.badgeTeal
                              ? 'bg-[#0E7490] text-white'
                              : 'bg-[#DC2626] text-white'
                        }`}
                      >
                        {m.badge}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="hidden lg:block p-3.5 border-t border-[#DCE4EC] bg-slate-50/70">
          <div className="text-xs font-bold text-[#0F172A] truncate">{currentUser.full_name}</div>
          <div className="text-[11px] text-[#64748B] truncate">
            {currentUser.username} · Máy lẻ {currentUser.internal_ext}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-2.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626] text-xs font-semibold transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* TOP HEADER */}
        <header className="bg-white border-b border-[#DCE4EC] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 flex-wrap sticky top-0 z-20">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#0F172A] truncate">
              {room.room_name} · {bed.bed_label} · {patient.patient_code} · {patient.full_name} (78t)
              {' · '}
              <span>
                Nguy cơ ngã: <strong className={riskMeta.colorClass}>{riskMeta.label}</strong>
              </span>
            </div>
            <div className="text-xs text-[#475569] truncate tabular-nums">
              {room.building} · {room.floor} · {room.department} · Heartbeat:{' '}
              <strong>{formatVNTime(camera.last_heartbeat_at)}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <StatusBadge meta={CAMERA_BADGE[camera.status]} />
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
              <Info className="w-3 h-3" />
              Dữ liệu demo
            </span>
            <button
              type="button"
              onClick={toggleSound}
              title="Phím tắt: M (chỉ tắt còi, không xác nhận sự cố)"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                soundEnabled
                  ? 'bg-white border-[#DCE4EC] text-[#0F172A] hover:bg-slate-50'
                  : 'bg-[#F1F5F9] border-[#CBD5E1] text-[#64748B]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#0E7490]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>{soundEnabled ? 'Âm báo: BẬT' : 'Âm báo: TẮT'}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden px-2.5 py-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold"
            >
              Đăng xuất
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-5 pb-20 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      <FalseAlarmModal />
      <IncidentDetailDrawer />
      <ToastContainer />
    </div>
  );
}
