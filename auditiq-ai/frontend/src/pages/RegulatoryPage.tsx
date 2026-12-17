import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, ExternalLink, Plus } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, Modal, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const RegulatoryPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<any>(null);
  const [form, setForm] = useState({
    title: '',
    jurisdiction: 'European Union',
    frameworkCode: 'GDPR',
    sourceName: 'EUR-Lex Official Portal',
    sourceUrl: 'https://eur-lex.europa.eu',
    publicationDate: new Date().toISOString().slice(0, 10),
    affectedRequirement: '',
    summary: '',
    impactAssessment: '',
    impactSeverity: 'High',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['regulatory'],
    queryFn: async () => (await api.get('/regulatory')).data,
  });

  const addUpdate = useMutation({
    mutationFn: async () => (await api.post('/regulatory', form)).data,
    onSuccess: () => {
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['regulatory'] });
    },
  });

  const runComplianceAgent = useMutation({
    mutationFn: async (regulatoryUpdateId: string) =>
      (await api.post('/ai/compliance-intelligence/analyze', { regulatoryUpdateId })).data,
    onSuccess: (res) => setAiAnalysis(res),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load regulatory updates." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Regulatory Change Intelligence"
        subtitle="Monitor configured regulatory feeds, assess requirement impacts, and identify affected controls & policies."
        actions={
          hasPermission('regulatory:manage') && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> Log Regulatory Update
            </Button>
          )
        }
      />

      <div className="enterprise-card p-3 mb-4 text-xs text-[var(--color-secondary)] bg-slate-50 dark:bg-slate-800/40">
        <strong>Feed Transparency Notice:</strong> {data.feedNotice}
      </div>

      {aiAnalysis && (
        <div className="enterprise-card p-4 mb-4 border-[#243B64] text-xs space-y-1.5">
          <div className="font-semibold text-sm flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#243B64]" />
            Compliance Intelligence Agent Impact Assessment ({aiAnalysis.agentRun?.executionMode})
          </div>
          <p>{aiAnalysis.analysis?.summary}</p>
          <div>
            <strong>Affected Controls:</strong>{' '}
            {(aiAnalysis.analysis?.affectedControls || []).join(', ') || 'None'}
          </div>
          <div>
            <strong>Policy Mismatches:</strong>{' '}
            {(aiAnalysis.analysis?.policyMismatches || []).join('; ') || 'None'}
          </div>
        </div>
      )}

      <div className="space-y-3 mb-6">
        {data.items.map((u: any) => (
          <div key={u._id} className="enterprise-card p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs text-[#243B64]">{u.updateCode}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {u.frameworkCode}
                </span>
                <h3 className="text-sm font-semibold">{u.title}</h3>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge value={u.impactSeverity} />
                <StatusBadge value={u.reviewStatus} />
              </div>
            </div>
            <p className="text-xs text-[var(--color-secondary)]">{u.summary}</p>
            <div className="text-xs">
              <strong>Affected Requirement:</strong> {u.affectedRequirement}
            </div>
            <div className="text-xs">
              <strong>Impact Assessment:</strong> {u.impactAssessment}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--color-border)] text-xs">
              <div className="flex items-center gap-3 text-[var(--color-secondary)]">
                <span>Published: {new Date(u.publicationDate).toLocaleDateString()}</span>
                {u.effectiveDate && (
                  <span>Effective: {new Date(u.effectiveDate).toLocaleDateString()}</span>
                )}
                <a
                  href={u.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#243B64] hover:underline"
                >
                  {u.sourceName} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => runComplianceAgent.mutate(u._id)}
              >
                <Bot className="w-3.5 h-3.5" /> Analyze Policy & Control Impact
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log Regulatory Update">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addUpdate.mutate();
          }}
          className="space-y-3"
        >
          <input
            required
            placeholder="Title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="Framework Code (e.g. GDPR)"
              value={form.frameworkCode}
              onChange={(e) => setForm({ ...form, frameworkCode: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
            <input
              required
              placeholder="Jurisdiction"
              value={form.jurisdiction}
              onChange={(e) => setForm({ ...form, jurisdiction: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <input
            required
            type="url"
            placeholder="Official Source URL"
            value={form.sourceUrl}
            onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <input
            required
            placeholder="Affected Requirement"
            value={form.affectedRequirement}
            onChange={(e) => setForm({ ...form, affectedRequirement: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <textarea
            required
            rows={2}
            placeholder="Summary"
            value={form.summary}
            onChange={(e) => setForm({ ...form, summary: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <textarea
            required
            rows={2}
            placeholder="Impact assessment"
            value={form.impactAssessment}
            onChange={(e) => setForm({ ...form, impactAssessment: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Update</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
