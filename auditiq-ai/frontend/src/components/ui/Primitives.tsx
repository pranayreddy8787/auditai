import React from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';

export const StatusBadge: React.FC<{ value: string }> = ({ value }) => {
  const v = (value || '').toLowerCase();
  let cls = 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

  if (
    ['effective', 'completed', 'approved', 'resolved', 'compliant', 'met', 'low'].includes(v)
  ) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
  } else if (
    [
      'partially effective',
      'in progress',
      'under review',
      'pending validation',
      'pending review',
      'pending approval',
      'pending human review',
      'ai evaluated - pending human approval',
      'partially compliant',
      'partially met',
      'medium',
      'planned',
      'needs revision',
    ].includes(v)
  ) {
    cls = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
  } else if (
    ['ineffective', 'critical', 'high', 'overdue', 'rejected', 'expired', 'gap identified', 'non-compliant', 'blocked_safety'].includes(v)
  ) {
    cls = 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${cls}`}>
      {value}
    </span>
  );
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
    size?: 'sm' | 'md';
  }
> = ({ variant = 'primary', size = 'md', className = '', children, ...props }) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizes = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm';
  const variants = {
    primary: 'bg-[#243B64] hover:bg-[#1B2E4F] text-white',
    secondary:
      'bg-white dark:bg-slate-800 border border-[#E4E7EC] dark:border-slate-700 text-[#182230] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700',
    danger: 'bg-[#DC2626] hover:bg-red-700 text-white',
    ghost: 'text-[#667085] hover:text-[#182230] hover:bg-slate-100 dark:hover:bg-slate-800',
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--color-border)] mb-5">
    <div>
      <h1 className="text-xl font-semibold tracking-tight text-[var(--color-text)]">{title}</h1>
      {subtitle && <p className="text-sm text-[var(--color-secondary)] mt-0.5">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({ label = 'Loading records...' }) => (
  <div className="enterprise-card p-10 flex flex-col items-center justify-center text-[var(--color-secondary)]">
    <Loader2 className="w-6 h-6 animate-spin text-[#243B64] mb-2" />
    <span className="text-sm">{label}</span>
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div className="enterprise-card p-6 border-red-200 bg-red-50/50 dark:bg-red-950/20 flex items-center justify-between gap-4">
    <div className="flex items-center gap-3 text-red-700 dark:text-red-300">
      <AlertCircle className="w-5 h-5 shrink-0" />
      <span className="text-sm">{message}</span>
    </div>
    {onRetry && (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    )}
  </div>
);

export const EmptyState: React.FC<{ title: string; description: string }> = ({
  title,
  description,
}) => (
  <div className="enterprise-card p-10 text-center">
    <p className="text-sm font-medium text-[var(--color-text)]">{title}</p>
    <p className="text-xs text-[var(--color-secondary)] mt-1">{description}</p>
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="enterprise-card w-full max-w-xl max-h-[90vh] overflow-y-auto p-5">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border)] mb-4">
          <h3 className="text-base font-semibold">{title}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
}

export function DataTable<T>({
  rows,
  columns,
  pageSize = 10,
  onRowClick,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  pageSize?: number;
  onRowClick?: (row: T) => void;
}) {
  const [sortKey, setSortKey] = React.useState<string | null>(null);
  const [sortAsc, setSortAsc] = React.useState(true);
  const [page, setPage] = React.useState(1);

  const sorted = React.useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    return [...rows].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (av < bv) return sortAsc ? -1 : 1;
      if (av > bv) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [rows, columns, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="enterprise-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] bg-slate-50/70 dark:bg-slate-800/50 text-xs font-medium text-[var(--color-secondary)] uppercase tracking-wider">
              {columns.map((c) => (
                <th
                  key={c.key}
                  onClick={() => {
                    if (!c.sortValue) return;
                    if (sortKey === c.key) setSortAsc(!sortAsc);
                    else {
                      setSortKey(c.key);
                      setSortAsc(true);
                    }
                  }}
                  className={`px-4 py-3 ${c.sortValue ? 'cursor-pointer select-none hover:text-[var(--color-text)]' : ''}`}
                >
                  {c.header}
                  {sortKey === c.key ? (sortAsc ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {paged.map((row, idx) => (
              <tr
                key={idx}
                onClick={() => onRowClick?.(row)}
                className={`${
                  onRowClick ? 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40' : ''
                } transition-colors`}
              >
                {columns.map((c) => (
                  <td key={c.key} className="px-4 py-3 align-middle">
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--color-border)] text-xs text-[var(--color-secondary)]">
          <span>
            Showing {(currentPage - 1) * pageSize + 1}–
            {Math.min(currentPage * pageSize, sorted.length)} of {sorted.length}
          </span>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="secondary"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </Button>
            <span className="px-2">
              {currentPage} / {totalPages}
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
