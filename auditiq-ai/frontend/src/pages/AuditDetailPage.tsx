import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, FileText } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  Button,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives';

export const AuditDetailPage: React.FC = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [note, setNote] = useState('');
  const [wpTitle, setWpTitle] = useState('');
  const [wpSummary, setWpSummary] = useState('');
  const [memoryResult, setMemoryResult] = useState<any>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['audit', id],
    queryFn: async () => (await api.get(`/audits/${id}`)).data,
  });

  const updateStatus = useMutation({
    mutationFn: async (status: string) => (await api.patch(`/audits/${id}`, { status })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['audit', id] }),
  });

  const approveAudit = useMutation({
    mutationFn: async () => (await api.post(`/audits/${id}/approve`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['audit', id] }),
  });

  const addObservation = useMutation({
    mutationFn: async () => (await api.post(`/audits/${id}/observations`, { note })).data,
    onSuccess: () => {
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['audit', id] });
    },
  });

  const addWorkpaper = useMutation({
    mutationFn: async () =>
      (await api.post(`/audits/${id}/workpapers`, { title: wpTitle, summary: wpSummary })).data,
    onSuccess: () => {
      setWpTitle('');
      setWpSummary('');
      queryClient.invalidateQueries({ queryKey: ['audit', id] });
    },
  });

  const runMemoryAgent = useMutation({
    mutationFn: async () =>
      (await api.post('/ai/audit-memory/analyze', { auditId: id })).data,
    onSuccess: (res) => {
      setMemoryResult(res);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Audit project not found." onRetry={() => refetch()} />;

  const { audit, procedures, workpapers } = data;

  return (
    <div>
      <PageHeader
        title={`${audit.auditCode} — ${audit.title}`}
        subtitle={`Type: ${audit.auditType} · Manager: ${audit.auditManagerId?.name || 'N/A'} · Target End: ${new Date(
          audit.targetEndDate
        ).toLocaleDateString()}`}
        actions={
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => runMemoryAgent.mutate()}
              disabled={runMemoryAgent.isPending}
            >
              <Bot className="w-4 h-4" />
              {runMemoryAgent.isPending ? 'Analyzing Memory...' : 'Run Audit Memory Agent'}
            </Button>
            {hasPermission('audits:edit') && (
              <select
                value={audit.status}
                onChange={(e) => updateStatus.mutate(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-md"
              >
                {['Draft', 'Planned', 'In Progress', 'Under Review', 'Completed', 'Archived'].map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>
            )}
            {hasPermission('audits:approve') && !audit.approvedAt && (
              <Button size="sm" onClick={() => approveAudit.mutate()}>
                <CheckCircle2 className="w-4 h-4" /> Approve Audit
              </Button>
            )}
          </>
        }
      />

      {memoryResult && (
        <div className="enterprise-card p-4 mb-5 border-amber-300 bg-amber-50/40 dark:bg-amber-950/20">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#243B64]" />
              Persistent Audit Memory Analysis ({memoryResult.agentRun?.executionMode})
            </h3>
            <span className="text-xs text-[var(--color-secondary)]">
              Cited: {(memoryResult.analysis?.citedRecordIds || []).join(', ') || 'None'}
            </span>
          </div>
          <p className="text-sm mb-3">{memoryResult.analysis?.summary}</p>
          {(memoryResult.analysis?.recurringMatches || []).map((m: any, idx: number) => (
            <div
              key={idx}
              className="p-3 bg-[var(--color-surface)] rounded border border-[var(--color-border)] text-xs space-y-1 mb-2"
            >
              <div className="font-semibold text-red-700 dark:text-red-400">
                Recurring Pattern Detected: {m.controlCode} — {m.controlName}
              </div>
              <p>{m.explanation}</p>
              <p className="text-[var(--color-secondary)]">
                <strong>Recommendation:</strong> {m.recommendedAction} (Human review required)
              </p>
            </div>
          ))}
          {(memoryResult.analysis?.recalledMemories || []).length > 0 && (
            <div className="mt-3 pt-3 border-t border-[var(--color-border)] space-y-1.5">
              <div className="text-xs font-semibold">
                Hindsight Recalled Historical Memories ({memoryResult.analysis.recalledMemories.length})
              </div>
              {memoryResult.analysis.recalledMemories.map((rm: any, ri: number) => (
                <div
                  key={ri}
                  className="p-2 bg-[var(--color-surface)] rounded border border-[var(--color-border)] text-xs"
                >
                  <span className="font-semibold text-[#243B64]">
                    [{rm.documentId || rm.type || 'Memory'}]
                  </span>{' '}
                  {rm.text}
                </div>
              ))}
            </div>
          )}
          {(memoryResult.hindsightOperations || []).length > 0 && (
            <div className="mt-2 text-[11px] text-[var(--color-secondary)]">
              Hindsight Trace:{' '}
              {memoryResult.hindsightOperations
                .map(
                  (op: any) =>
                    `${op.operation}(status=${op.hindsightStatus}, bank=${op.bankId || 'n/a'})`
                )
                .join(' · ')}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="enterprise-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Objectives & Scope</h2>
              <StatusBadge value={audit.status} />
            </div>
            <p className="text-sm text-[var(--color-secondary)]">
              <strong>Objectives:</strong> {audit.objectives}
            </p>
            <p className="text-sm text-[var(--color-secondary)]">
              <strong>Scope:</strong> {audit.scope}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {(audit.frameworks || []).map((fw: any) => (
                <Link
                  key={fw._id}
                  to={`/frameworks/${fw._id}`}
                  className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-slate-800 hover:underline"
                >
                  {fw.code} — {fw.name}
                </Link>
              ))}
            </div>
          </div>

          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">Audit Procedures ({procedures.length})</h2>
            {procedures.length === 0 ? (
              <p className="text-xs text-[var(--color-secondary)]">No procedures added yet.</p>
            ) : (
              <div className="space-y-2.5">
                {procedures.map((p: any) => (
                  <div key={p._id} className="p-3 rounded border border-[var(--color-border)] text-xs">
                    <div className="flex items-center justify-between font-semibold mb-1">
                      <span>
                        {p.procedureCode}: {p.title}
                      </span>
                      <StatusBadge value={p.status} />
                    </div>
                    <p className="text-[var(--color-secondary)]">{p.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">Audit Workpapers ({workpapers.length})</h2>
            <div className="space-y-2.5 mb-4">
              {workpapers.map((wp: any) => (
                <div key={wp._id} className="p-3 rounded border border-[var(--color-border)] text-xs">
                  <div className="flex items-center justify-between font-semibold mb-1">
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" /> {wp.workpaperCode}: {wp.title}
                    </span>
                    <StatusBadge value={wp.testingConclusion} />
                  </div>
                  <p className="text-[var(--color-secondary)]">{wp.summary}</p>
                </div>
              ))}
            </div>
            {hasPermission('workpapers:edit') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addWorkpaper.mutate();
                }}
                className="space-y-2 pt-3 border-t border-[var(--color-border)]"
              >
                <div className="text-xs font-medium">Submit New Workpaper</div>
                <input
                  required
                  value={wpTitle}
                  onChange={(e) => setWpTitle(e.target.value)}
                  placeholder="Workpaper title"
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
                <textarea
                  required
                  rows={2}
                  value={wpSummary}
                  onChange={(e) => setWpSummary(e.target.value)}
                  placeholder="Testing summary and sample observations..."
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
                <Button size="sm" type="submit" disabled={addWorkpaper.isPending}>
                  Submit Workpaper
                </Button>
              </form>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">Observations</h2>
            <div className="space-y-2 mb-3">
              {(audit.observations || []).map((obs: any, i: number) => (
                <div key={i} className="p-2.5 rounded bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <p>{obs.note}</p>
                  <span className="text-[11px] text-[var(--color-secondary)]">
                    {obs.authorId?.name || 'Auditor'} · {new Date(obs.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
            {hasPermission('workpapers:edit') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addObservation.mutate();
                }}
                className="flex gap-2"
              >
                <input
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add observation..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-[var(--color-border)] rounded-md"
                />
                <Button size="sm" type="submit">
                  Add
                </Button>
              </form>
            )}
          </div>

          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">Audit Timeline</h2>
            <div className="space-y-3">
              {(audit.timeline || []).map((ev: any, idx: number) => (
                <div key={idx} className="text-xs border-l-2 border-[#243B64] pl-3">
                  <div className="font-semibold">{ev.event}</div>
                  <div className="text-[var(--color-secondary)]">{ev.details}</div>
                  <div className="text-[11px] text-[var(--color-secondary)] mt-0.5">
                    {ev.actorName || 'System'} · {new Date(ev.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
