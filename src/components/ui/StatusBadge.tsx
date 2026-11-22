import type { SlotStatus } from '../../types/parking';
import { getStatusBg, getStatusLabel } from '../../utils/helpers';

interface StatusBadgeProps {
  status: SlotStatus;
  size?:  'sm' | 'md';
}

export default function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const bgClass  = getStatusBg(status);
  const label    = getStatusLabel(status);
  const sizeClass = size === 'sm'
    ? 'px-1.5 py-0.5 text-[10px]'
    : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border ${bgClass} ${sizeClass}`}
    >
      {label}
    </span>
  );
}
