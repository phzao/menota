import type { ListedStatus } from '@/lib/api-types';
import { STATUS_LABELS } from '@/lib/operation-status';

export function StatusBadge({ status }: { status: ListedStatus }) {
  const { label, tone } = STATUS_LABELS[status];
  return <span className={`badge badge-${tone}`}>{label}</span>;
}
