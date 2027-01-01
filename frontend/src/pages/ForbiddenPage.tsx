import { useLocation, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useTelecare } from '../context/TelecareContext';

export function ForbiddenPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser } = useTelecare();

  const isNurse = currentUser?.role === 'NURSE';
  const homePath = isNurse ? '/nurse/monitor' : '/doctor/cases';

  return (
    <div className="max-w-lg mx-auto mt-12 bg-white border border-[#FECACA] rounded-2xl p-8 text-center shadow-sm">
      <div className="w-12 h-12 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mx-auto mb-4">
        <Lock className="w-6 h-6" />
      </div>
      <h2 className="text-xl font-bold text-[#0F172A]">403 Forbidden</h2>
      <p className="text-sm text-[#475569] mt-2">
        Không có quyền truy cập vai trò này. Tài khoản{' '}
        <strong>{currentUser?.full_name}</strong> ({currentUser?.role}) không được phép mở route{' '}
        <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
          {location.pathname}
        </code>
        .
      </p>
      <button
        type="button"
        onClick={() => navigate(homePath, { replace: true })}
        className="mt-5 px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-sm font-semibold transition"
      >
        Quay về màn hình chính
      </button>
    </div>
  );
}
