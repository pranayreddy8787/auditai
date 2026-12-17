import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, PageHeader } from '../components/ui/Primitives';

const REPORT_OPTIONS = [
  { id: 'audit-summary', label: 'Audit Summary Report' },
  { id: 'executive-risk', label: 'Executive Risk Report' },
  { id: 'compliance-gap', label: 'Compliance Gap Report' },
  { id: 'control-effectiveness', label: 'Control Effectiveness Report' },
  { id: 'remediation', label: 'Remediation Report' },
  { id: 'framework-coverage', label: 'Framework Coverage Report' },
  { id: 'historical-audit-comparison', label: 'Historical Audit Comparison Report' },
];

export const ReportsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const [selectedType, setSelectedType] = useState('audit-summary');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['report-preview', selectedType],
    queryFn: async () => (await api.get(`/reports/preview/${selectedType}`)).data,
  });

  const downloadExport = async (format: 'pdf' | 'xlsx') => {
    const res = await api.get(`/reports/export/${selectedType}`, {
      params: { format },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditiq-${selectedType}.${format}`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Generate audit-ready PDF and Excel reports with scope, timestamps, and traceable source record IDs."
        actions={
          hasPermission('reports:export') && (
            <>
              <Button size="sm" variant="secondary" onClick={() => downloadExport('xlsx')}>
                <FileSpreadsheet className="w-4 h-4" /> Export Excel
              </Button>
              <Button size="sm" onClick={() => downloadExport('pdf')}>
                <Download className="w-4 h-4" /> Export PDF
              </Button>
            </>
          )
        }
      />

      <div className="flex flex-wrap gap-2 mb-5">
        {REPORT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            onClick={() => setSelectedType(opt.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
              selectedType === opt.id
                ? 'bg-[#243B64] text-white border-[#243B64]'
                : 'bg-[var(--color-surface)] border-[var(--color-border)] hover:border-[#243B64]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState message="Failed to generate report preview." onRetry={() => refetch()} />
      ) : (
        <div className="enterprise-card p-5 space-y-4">
          <div className="flex flex-wrap justify-between gap-3 pb-3 border-b border-[var(--color-border)] text-xs">
            <div>
              <h2 className="text-base font-bold text-[#243B64] dark:text-slate-100">{data.title}</h2>
              <div className="text-[var(--color-secondary)]">
                Organization: {data.organization} · Scope: {data.scope}
              </div>
            </div>
            <div className="text-right text-[var(--color-secondary)]">
              <div>Generated: {new Date(data.generatedAt).toLocaleString()}</div>
              <div>Rows: {data.rows.length}</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-slate-50 dark:bg-slate-800/60">
                  {data.columns.map((c: string) => (
                    <th key={c} className="px-3 py-2 font-semibold">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {data.rows.map((row: any[], idx: number) => (
                  <tr key={idx}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2">
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
