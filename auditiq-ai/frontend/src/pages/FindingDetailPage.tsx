import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, Repeat } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const FindingDetailPage: React.FC = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [reassessStatus, setReassessStatus] = useState('Pending Validation');
  const [reassessNotes, setReassessNotes] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['finding', id],
    queryFn: async () => (await api.get(`/findings/${id}`)).data,
  });

  const approveFinding = useMutation({
    mutationFn: async () => (await api.post(`/findings/${id}/approve`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['finding', id] }),
  });

  const reassess = useMutation({
    mutationFn: async () =>
      (await api.post(`/findings/${id}/reassess`, { remediationStatus: reassessStatus, notes: reassessNotes }))
        .data,
    onSuccess: () => {
      setReassessNotes('');
      queryClient.invalidateQueries({ queryKey: ['finding', id] });
    },
  });

  const draftRemediation = useMutation({
    mutationFn: async () => (await api.post('/ai/remediation/draft', { findingId: id })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['finding', id] }),
  });

  const approveTask = useMutation({
    mutationFn: async (taskId: string) =>
      (await api.post(`/remediation/${taskId}/approve`, { decision: 'Approved' })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['finding', id] }),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Finding not found." onRetry={() => refetch()} />;

  const { finding, remediationTasks } = data;

  return (
    <div>
      <PageHeader
        title={`${finding.findingCode} — ${finding.title}`}
        subtitle={`Owner: ${finding.assignedOwnerId?.name || 'Unassigned'} · Target: ${new Date(
          finding.targetCompletionDate
        ).toLocaleDateString()}`}
        actions={
          <>
            <StatusBadge value={finding.severity} />
            <StatusBadge value={finding.remediationStatus} />
            {hasPermission('ai:run') && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => draftRemediation.mutate()}
                disabled={draftRemediation.isPending}
              >
                <Bot className="w-4 h-4" />
                {draftRemediation.isPending ? 'Drafting...' : 'Draft AI Remediation Plan'}
              </Button>
            )}
            {hasPermission('findings:approve') && finding.approvalStatus === 'Pending Approval' && (
              <Button size="sm" onClick={() => approveFinding.mutate()}>
                <CheckCircle2 className="w-4 h-4" /> Approve Finding
              </Button>
            )}
          </>
        }
      />

      {finding.isRecurring && finding.recurrenceAnalysis && (
        <div className="enterprise-card p-4 mb-5 border-red-300 bg-red-50/50 dark:bg-red-950/20 text-xs space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-sm text-red-700 dark:text-red-300">
            <Repeat className="w-4 h-4" />
            Persistent Audit Memory: Recurring Control Failure Detected
          </div>
          <p>{finding.recurrenceAnalysis.explanation}</p>
          <div className="text-[var(--color-secondary)]">
            Cited Historical Records: {(finding.recurrenceAnalysis.citedRecords || []).join(', ')} ·
            Similarity: {Math.round((finding.recurrenceAnalysis.similarityScore || 0.85) * 100)}%
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="enterprise-card p-4 space-y-3 text-sm">
            <h2 className="font-semibold">Finding Details</h2>
            <p className="text-[var(--color-secondary)]">{finding.description}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2">
              <div className="p-3 rounded bg-slate-50 dark:bg-slate-800">
                <div className="font-semibold mb-1">Root Cause</div>
                <div>{finding.rootCause}</div>
              </div>
              <div className="p-3 rounded bg-slate-50 dark:bg-slate-800">
                <div className="font-semibold mb-1">Business Impact</div>
                <div>{finding.businessImpact}</div>
              </div>
            </div>
            <div className="text-xs">
              <strong>Corrective Action:</strong> {finding.correctiveAction}
            </div>
            {finding.controlId && (
              <div className="text-xs">
                <strong>Linked Control:</strong>{' '}
                <Link to={`/controls/${finding.controlId._id}`} className="text-[#243B64] underline">
                  {finding.controlId.controlCode} — {finding.controlId.name}
                </Link>
              </div>
            )}
          </div>

          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">
              Remediation Tasks ({remediationTasks.length})
            </h2>
            <div className="space-y-2.5">
              {remediationTasks.map((t: any) => (
                <div key={t._id} className="p-3 rounded border border-[var(--color-border)] text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      {t.taskCode}: {t.title} {t.aiGenerated && '(AI Drafted)'}
                    </span>
                    <div className="flex items-center gap-2">
                      <StatusBadge value={t.status} />
                      <StatusBadge value={t.humanApprovalStatus} />
                    </div>
                  </div>
                  <p className="text-[var(--color-secondary)]">{t.description}</p>
                  {t.humanApprovalStatus === 'Pending Approval' && hasPermission('remediation:approve') && (
                    <Button size="sm" onClick={() => approveTask.mutate(t._id)}>
                      Approve Proposed Plan
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="enterprise-card p-4 h-fit">
          <h2 className="text-sm font-semibold mb-3">Human Reassessment & Closure</h2>
          {hasPermission('findings:close') ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reassess.mutate();
              }}
              className="space-y-3"
            >
              <select
                value={reassessStatus}
                onChange={(e) => setReassessStatus(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
              >
                {['Open', 'In Progress', 'Pending Validation', 'Resolved', 'Overdue'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <textarea
                required
                rows={3}
                value={reassessNotes}
                onChange={(e) => setReassessNotes(e.target.value)}
                placeholder="Verification notes..."
                className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
              />
              <Button type="submit" size="sm" className="w-full">
                Submit Reassessment
              </Button>
            </form>
          ) : (
            <p className="text-xs text-[var(--color-secondary)]">
              Only Audit Manager or Chief Audit Executive can close findings.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
