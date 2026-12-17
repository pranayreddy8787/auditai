import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Database, Lock, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const GovernancePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['governance'],
    queryFn: async () => (await api.get('/governance')).data,
  });

  const reviewRec = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'Approved' | 'Rejected' }) =>
      (
        await api.post(`/ai/recommendations/${id}/review`, {
          decision,
          reviewNotes: `Reviewed via AI Governance queue (${decision}).`,
        })
      ).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['governance'] }),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) {
    return (
      <ErrorState
        message="Unable to load AI governance logs (requires Audit Manager, CAE, or Super Admin role)."
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="AI Governance & Immutable Activity Logs"
        subtitle="Human-in-the-loop approval queue, least-privilege AI safety guardrails, agent execution trace, and immutable audit trail."
      />

      {/* Least Privilege Policy Banner */}
      <div className="enterprise-card p-4 mb-5">
        <h2 className="text-sm font-semibold flex items-center gap-2 mb-3">
          <Lock className="w-4 h-4 text-[#243B64]" /> Enforced AI Least-Privilege Policy
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {[
            'AI cannot approve its own audit findings',
            'AI cannot close findings without human validation',
            'AI cannot modify historical audit evidence',
            'AI cannot change control status autonomously',
            'AI cannot invent regulatory requirements',
            'AI cannot bypass tenant or role permissions',
          ].map((rule) => (
            <div
              key={rule}
              className="p-2.5 rounded border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/30 flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{rule}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Hindsight Persistent Memory Activity Panel */}
      <div className="enterprise-card p-4 mb-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Database className="w-4 h-4 text-[#243B64]" /> Hindsight Persistent Audit Memory
          </h2>
          <StatusBadge
            value={
              data.hindsightStatus?.status === 'available'
                ? 'Effective'
                : data.hindsightStatus?.status === 'not_configured'
                  ? 'Pending Review'
                  : 'Ineffective'
            }
          />
        </div>
        <div className="text-xs text-[var(--color-secondary)] mb-3">
          Status: <strong>{data.hindsightStatus?.status || 'unknown'}</strong>
          {data.hindsightStatus?.baseUrl && ` · Endpoint: ${data.hindsightStatus.baseUrl}`}
          {data.hindsightStatus?.message && ` · ${data.hindsightStatus.message}`}
          {data.hindsightStatus?.error && ` · Error: ${data.hindsightStatus.error}`}
        </div>
        <div className="space-y-1.5 max-h-48 overflow-y-auto">
          {(data.hindsightLogs || []).length === 0 ? (
            <p className="text-xs text-[var(--color-secondary)]">
              No Hindsight retain/recall operations logged yet. Upload a report, record a control test, or run Audit Memory to trace operations.
            </p>
          ) : (
            (data.hindsightLogs || []).map((hl: any) => (
              <div
                key={hl._id}
                className="p-2 rounded border border-[var(--color-border)] text-xs flex items-center justify-between gap-3"
              >
                <div>
                  <span className="font-semibold text-[#243B64] dark:text-blue-300">{hl.action}</span>{' '}
                  <span className="text-[var(--color-secondary)]">— {hl.details}</span>
                </div>
                <span className="text-[11px] text-[var(--color-secondary)] shrink-0">
                  {new Date(hl.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Human Approval Queue */}
      <div className="enterprise-card p-4 mb-5">
        <h2 className="text-sm font-semibold mb-3">
          AI Recommendations Approval Queue ({data.recommendations.length})
        </h2>
        <div className="space-y-2.5">
          {data.recommendations.map((rec: any) => (
            <div key={rec._id} className="p-3 rounded border border-[var(--color-border)] text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sm">
                  {rec.recommendationCode}: {rec.title}
                </span>
                <div className="flex items-center gap-2">
                  <StatusBadge value={rec.riskLevel} />
                  <StatusBadge value={rec.approvalStatus} />
                </div>
              </div>
              <p className="text-[var(--color-secondary)]">{rec.reasoning}</p>
              <div className="text-[11px] text-[var(--color-secondary)]">
                Agent: {rec.agentName} · Confidence: {Math.round((rec.confidenceLevel || 0) * 100)}% ·
                Cited:{' '}
                {(rec.supportingRecords || []).map((s: any) => s.recordCode).join(', ') || 'None'}
              </div>
              {rec.approvalStatus === 'Pending Human Review' &&
                hasPermission('ai:approve_recommendations') && (
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() => reviewRec.mutate({ id: rec._id, decision: 'Approved' })}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve Recommendation
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => reviewRec.mutate({ id: rec._id, decision: 'Rejected' })}
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </Button>
                  </div>
                )}
            </div>
          ))}
        </div>
      </div>

      {/* Agent Runs & Immutable Activity Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">AI Agent Execution History</h2>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data.agentRuns.map((run: any) => (
              <div key={run._id} className="p-2.5 rounded border border-[var(--color-border)] text-xs">
                <div className="flex justify-between font-semibold">
                  <span>{run.agentName}</span>
                  <StatusBadge value={run.status} />
                </div>
                <div className="text-[var(--color-secondary)] mt-0.5">{run.outputSummary}</div>
                <div className="text-[11px] text-[var(--color-secondary)] mt-1">
                  Mode: {run.executionMode} · Triggered by: {run.triggeredBy?.name || 'User'} ·{' '}
                  {run.durationMs}ms
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Immutable Audit Activity Log</h2>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {data.activityLogs.map((log: any) => (
              <div key={log._id} className="p-2.5 rounded border border-[var(--color-border)] text-xs">
                <div className="flex justify-between font-semibold">
                  <span>{log.action}</span>
                  <span className="text-[11px] text-[var(--color-secondary)]">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="text-[var(--color-secondary)]">{log.details}</div>
                <div className="text-[11px] text-[var(--color-secondary)] mt-0.5">
                  {log.actorName} ({log.actorRole}) · {log.entityType}{' '}
                  {log.entityCode || log.entityId || ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
