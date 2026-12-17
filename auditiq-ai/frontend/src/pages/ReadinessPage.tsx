import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Info } from 'lucide-react';
import { api } from '../services/api';
import { ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const ReadinessPage: React.FC = () => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['readiness'],
    queryFn: async () => (await api.get('/readiness')).data,
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to compute readiness score." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="AI Audit Readiness Engine"
        subtitle="Real-time readiness indicator across control effectiveness, evidence coverage, findings, remediation timeliness, and framework mapping."
      />

      <div className="enterprise-card p-3 mb-5 flex items-start gap-2.5 text-xs bg-slate-50 dark:bg-slate-800/40">
        <Info className="w-4 h-4 text-[#243B64] shrink-0 mt-0.5" />
        <div>
          <strong>Management Indicator Disclaimer:</strong> {data.disclaimer}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
        <div className="enterprise-card p-6 flex flex-col items-center justify-center text-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-secondary)]">
            Overall Readiness Score
          </div>
          <div className="text-5xl font-bold text-[#243B64] dark:text-blue-300 my-3">
            {data.overallScore}%
          </div>
          <StatusBadge
            value={
              data.overallScore >= 80
                ? 'Compliant'
                : data.overallScore >= 60
                  ? 'Partially Compliant'
                  : 'Non-Compliant'
            }
          />
          <div className="text-[11px] text-[var(--color-secondary)] mt-3">
            Calculated: {new Date(data.calculatedAt).toLocaleString()}
          </div>
        </div>

        <div className="enterprise-card p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold mb-3">Category Breakdown (Configurable Weights)</h2>
          <div className="space-y-3">
            {data.categories.map((cat: any) => (
              <div key={cat.key} className="text-xs">
                <div className="flex justify-between mb-1">
                  <span className="font-medium">
                    {cat.label} (Weight: {cat.weight}%)
                  </span>
                  <span>
                    <strong>{cat.score}%</strong> · Contribution: {cat.weightedContribution} pts
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-[#243B64]" style={{ width: `${cat.score}%` }} />
                </div>
                <div className="text-[11px] text-[var(--color-secondary)] mt-0.5">{cat.details}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Critical Readiness Gaps</h2>
          <div className="space-y-2">
            {data.criticalGaps.map((g: any, idx: number) => (
              <div
                key={idx}
                className="p-2.5 rounded border border-[var(--color-border)] text-xs flex items-start justify-between gap-2"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      {g.area} ({g.recordRef})
                    </div>
                    <div className="text-[var(--color-secondary)]">{g.description}</div>
                  </div>
                </div>
                <StatusBadge value={g.severity} />
              </div>
            ))}
          </div>
        </div>

        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Recommended Actions & Methodology</h2>
          <ul className="list-disc pl-4 text-xs space-y-1.5 mb-4">
            {data.recommendedActions.map((act: string, i: number) => (
              <li key={i}>{act}</li>
            ))}
          </ul>
          <div className="p-3 rounded bg-slate-50 dark:bg-slate-800 text-xs text-[var(--color-secondary)]">
            <strong>Scoring Methodology:</strong> {data.methodology}
          </div>
        </div>
      </div>
    </div>
  );
};
