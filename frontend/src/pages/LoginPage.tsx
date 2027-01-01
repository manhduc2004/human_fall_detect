import type { FormEvent } from 'react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
} from 'lucide-react';
import { useTelecare } from '../context/TelecareContext';

export function LoginPage() {
  const navigate = useNavigate();
  const { session, currentUser, login } = useTelecare();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (session && currentUser) {
    return (
      <Navigate
        to={currentUser.role === 'DOCTOR' ? '/doctor/cases' : '/nurse/monitor'}
        replace
      />
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await login(username, password);
      if (!res.ok || !res.role) {
        setError(res.error || 'Đăng nhập thất bại.');
        return;
      }
      setPassword('');
      navigate(res.role === 'DOCTOR' ? '/doctor/cases' : '/nurse/monitor', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-white border border-[#DCE4EC] rounded-2xl shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left column */}
        <div className="md:col-span-5 bg-[#ECFEFF] border-b md:border-b-0 md:border-r border-[#CFFAFE] p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#0E7490] text-white flex items-center justify-center shadow-sm">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-[#0F172A] leading-tight">AAL Telecare</h1>
                <p className="text-xs font-medium text-[#0E7490]">
                  Stage 3 MVP · Camera trực tiếp
                </p>
              </div>
            </div>

            <div className="mt-5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F5F9] border border-[#CBD5E1] text-[#475569] text-xs font-semibold">
              <Info className="w-3.5 h-3.5" />
              <span>Dữ liệu demo</span>
            </div>

            <ul className="mt-6 space-y-3 text-sm text-[#0F172A]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0E7490] mt-0.5 shrink-0" />
                <span>1 phòng (ROOM-01) · 1 giường (BED-01) · 1 bệnh nhân (PT-001)</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0E7490] mt-0.5 shrink-0" />
                <span>Vai trò: Điều dưỡng (NURSE) &amp; Bác sĩ (DOCTOR)</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#0E7490] mt-0.5 shrink-0" />
                <span>AI hỗ trợ phát hiện và cảnh báo — không chẩn đoán hay ra y lệnh</span>
              </li>
            </ul>
          </div>

          <div className="mt-8 pt-4 border-t border-[#BAE6FD] text-xs text-[#475569]">
            Phiên nội bộ · Bảo mật theo phân quyền RBAC
          </div>
        </div>

        {/* Right column: Login form (no self-registration) */}
        <div className="md:col-span-7 p-8">
          <h2 className="text-2xl font-bold text-[#0F172A]">Đăng nhập hệ thống</h2>
          <p className="text-sm text-[#475569] mt-1">
            Xác thực bằng tài khoản trong bảng{' '}
            <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">users</span>
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#0F172A] mb-1.5">
                Tên đăng nhập (<span className="font-mono text-xs">username</span>)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ví dụ: dd.thao hoặc bs.minh"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DCE4EC] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20 outline-none text-sm"
                autoComplete="username"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#0F172A] mb-1.5">Mật khẩu</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#DCE4EC] focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/20 outline-none text-sm"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                  aria-label="Hiện hoặc ẩn mật khẩu"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-medium flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm"
            >
              <span>{submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
