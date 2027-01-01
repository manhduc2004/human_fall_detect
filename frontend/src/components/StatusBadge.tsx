import type { BadgeMeta } from '../constants/status';

interface StatusBadgeProps {
  meta?: BadgeMeta;
  className?: string;
}

export function StatusBadge({ meta, className = '' }: StatusBadgeProps) {
  if (!meta) return null;
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${meta.bg} ${meta.text} ${meta.border} ${className}`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.spin ? 'animate-spin' : ''}`} />
      <span>{meta.label}</span>
    </span>
  );
}
