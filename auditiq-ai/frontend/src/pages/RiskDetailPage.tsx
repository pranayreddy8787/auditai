import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const RiskDetailPage: React.FC = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [rationale, setRationale] = useState('');
  const [resL, setResL] = useState(3);
  const [resI, setResI] = useState(3);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['risk', id],
    queryFn: async () => (await api.get(`/risks/${id}`)).data,
  });

  const assess = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/risks/${id}/assess`, {
          likelihood: data.risk.likelihood,
          impact: data.risk.impact,
          residualLikelihood: resL,
          residualImpact: resI,
          rationale,
        })
      ).data,
    onSuccess: () => {
      setRationale('');
      queryClient.invalidateQueries({ queryKey: ['risk', id] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Risk not found." onRetry={() => refetch()} />;

  const { risk, assessments } = data;

  return (
    <div>
      <PageHeader
        title={`${risk.riskCode} — ${risk.title}`}
        subtitle={`Category: ${risk.category} · Owner: ${risk.ownerId?.name || 'Unassigned'}`}
        actions={<StatusBadge value={risk.riskLevel} />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="enterprise-card p-4 space-y-3">
            <h2 className="text-sm font-semibold">Risk Profile & Mitigation</h2>
            <p className="text-sm text-[var(--color-secondary)]">{risk.description}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
              <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-800">
                <div className="text-[var(--color-secondary)]">Inherent Score</div>
                <div className="text-base font-bold">{risk.inherentScore} / 25</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-800">
                <div className="text-[var(--color-secondary)]">Residual Score</div>
                <div className="text-base font-bold">{risk.residualScore} / 25</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-800">
                <div className="text-[var(--color-secondary)]">Status</div>
                <div className="font-semibold mt-0.5">{risk.status}</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-slate-800">
                <div className="text-[var(--color-secondary)]">Linked Controls</div>
                <div className="font-semibold mt-0.5">{risk.relatedControls?.length || 0}</div>
              </div>
            </div>
            <div className="pt-2 text-xs">
              <strong>Mitigation Strategy:</strong> {risk.mitigationStrategy}
            </div>
            <div className="flex flex-wrap gap-2">
              {(risk.relatedControls || []).map((c: any) => (
                <Link
                  key={c._id}
                  to={`/controls/${c._id}`}
                  className="px-2.5 py-1 rounded border border-[var(--color-border)] text-xs hover:border-[#243B64]"
                >
                  {c.controlCode}: {c.name} ({c.status})
                </Link>
              ))}
            </div>
          </div>

          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">Risk Review & Assessment History</h2>
            <div className="space-y-2.5">
              {assessments.map((a: any) => (
                <div key={a._id} className="p-3 rounded border border-[var(--color-border)] text-xs">
                  <div className="flex justify-between font-semibold mb-1">
                    <span>
                      Inherent: {a.inherentScore} → Residual: {a.residualScore}
                    </span>
                    <span className="text-[var(--color-secondary)]">
                      {new Date(a.assessmentDate).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-[var(--color-secondary)]">{a.rationale}</p>
                  <div className="text-[11px] text-[var(--color-secondary)] mt-1">
                    Assessed by {a.assessedBy?.name || 'System'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="enterprise-card p-4 h-fit">
          <h2 className="text-sm font-semibold mb-3">Update Residual Assessment</h2>
          {hasPermission('risks:manage') ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                assess.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium mb-1">Residual Likelihood (1-5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={resL}
                  onChange={(e) => setResL(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Residual Impact (1-5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={resI}
                  onChange={(e) => setResI(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Assessment Rationale</label>
                <textarea
                  required
                  rows={3}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
              </div>
              <Button type="submit" size="sm" className="w-full" disabled={assess.isPending}>
                Record Assessment
              </Button>
            </form>
          ) : (
            <p className="text-xs text-[var(--color-secondary)]">Read-only access for your role.</p>
          )}
        </div>
      </div>
    </div>
  );
};
