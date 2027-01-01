import { useTelecare } from '../context/TelecareContext';

export function ToastContainer() {
  const { toasts } = useTelecare();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-32px)] pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto px-3.5 py-2.5 rounded-xl shadow-lg border text-xs font-medium text-white flex items-start gap-2 ${
            t.type === 'danger'
              ? 'bg-[#DC2626] border-red-400'
              : t.type === 'success'
                ? 'bg-[#16A34A] border-green-400'
                : t.type === 'warning'
                  ? 'bg-[#D97706] border-amber-400'
                  : 'bg-[#0F172A] border-slate-600'
          }`}
        >
          <span className="flex-1">{t.message}</span>
        </div>
      ))}
    </div>
  );
}
