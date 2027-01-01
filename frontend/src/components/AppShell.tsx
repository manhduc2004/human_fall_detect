import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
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
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CAMERA_BADGE, FALL_RISK_LABEL } from '../constants/status';
import { useTelecare } from '../context/TelecareContext';
import { formatVNDateTime, formatVNTime } from '../utils/format';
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
  const location = useLocation();
  const {
    currentUser,
    wsConnected,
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

  const [nowText, setNowText] = useState(() => formatVNDateTime(new Date().toISOString()));
  useEffect(() => {
    const id = window.setInterval(() => setNowText(formatVNDateTime(new Date().toISOString())), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!currentUser) return null;

  const isNurse = currentUser.role === 'NURSE';
  const unreadAlerts = isNurse ? pendingCount : escalatedCount;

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
  const activeMenu = menus.find((m) => location.pathname.startsWith(m.path.split('/:')[0]));
  const breadcrumbLabel = activeMenu?.label || (isNurse ? 'Giám sát bệnh nhân' : 'Ca cần đánh giá');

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
            <div className="text-[11px] font-medium text-[#64748B] truncate">
              {isNurse ? 'Điều dưỡng' : 'Bác sĩ'} /{' '}
              <span className="text-[#0E7490] font-semibold">{breadcrumbLabel}</span>
            </div>
            <div className="text-sm font-bold text-[#0F172A] truncate">
              {room.room_name} · {bed.bed_label} · {patient.patient_code} · {patient.full_name} (78t)
              {' · '}
              <span>
                Nguy cơ ngã: <strong className={riskMeta.colorClass}>{riskMeta.label}</strong>
              </span>
            </div>
            <div className="text-xs text-[#475569] truncate tabular-nums">
              {room.building} · {room.floor} · {room.department} · {nowText} · Heartbeat:{' '}
              <strong>{camera.last_heartbeat_at ? formatVNTime(camera.last_heartbeat_at) : '—'}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                wsConnected
                  ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                  : 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
              }`}
              title="Trạng thái đồng bộ thời gian thực WebSocket"
            >
              {wsConnected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              <span>{wsConnected ? 'WS Online' : 'Mất kết nối WS'}</span>
            </span>
            <StatusBadge meta={CAMERA_BADGE[camera.status]} />
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
              <Info className="w-3 h-3" />
              Dữ liệu demo
            </span>
            <button
              type="button"
              onClick={() => navigate(isNurse ? '/nurse/alerts' : '/doctor/cases')}
              className="relative inline-flex items-center justify-center p-1.5 rounded-lg border border-[#DCE4EC] bg-white hover:bg-slate-50 text-[#475569]"
              title={isNurse ? 'Mở Trung tâm cảnh báo' : 'Mở Ca cần đánh giá'}
              aria-label="Cảnh báo chưa xử lý"
            >
              <Bell className="w-4 h-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadAlerts}
                </span>
              )}
            </button>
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

        {!wsConnected && (
          <div className="bg-[#FEF2F2] border-b border-[#FECACA] px-4 sm:px-5 py-2 text-xs text-[#DC2626] font-medium flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Mất kết nối đồng bộ thời gian thực tới backend — hệ thống đang tự thử kết nối lại.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-5 pb-20 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      <FalseAlarmModal />
      <IncidentDetailDrawer />
      <ToastContainer />
    </div>
  );
}
