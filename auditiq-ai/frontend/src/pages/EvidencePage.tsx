import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileUp, Search, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  Button,
  DataTable,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives';

export const EvidencePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isHistorical, setIsHistorical] = useState(false);
  const [selectedControlId, setSelectedControlId] = useState('');
  const [uploadResult, setUploadResult] = useState<any>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['evidence', search, statusFilter],
    queryFn: async () =>
      (await api.get('/evidence', { params: { search, validationStatus: statusFilter, limit: 100 } }))
        .data,
  });

  const { data: controlsData } = useQuery({
    queryKey: ['controls-mini'],
    queryFn: async () => (await api.get('/controls', { params: { limit: 100 } })).data,
  });

  const uploadEvidence = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a file first');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title || file.name);
      fd.append('isHistoricalAuditReport', String(isHistorical));
      fd.append('runDocumentIntelligence', 'true');
      if (selectedControlId) fd.append('controlIds', selectedControlId);
      return (await api.post('/evidence/upload', fd)).data;
    },
    onSuccess: (res) => {
      setUploadResult(res);
      setUploadOpen(false);
      setTitle('');
      setFile(null);
      queryClient.invalidateQueries({ queryKey: ['evidence'] });
      queryClient.invalidateQueries({ queryKey: ['findings'] });
    },
  });

  const validateEvidence = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'Approved' | 'Rejected' }) =>
      (
        await api.post(`/evidence/${id}/validate`, {
          validationStatus: status,
          validationNotes: `Human ${status.toLowerCase()} after reviewing AI advisory evaluation.`,
        })
      ).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['evidence'] }),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load evidence repository." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Evidence Repository"
        subtitle="Upload PDF, DOCX, XLSX, CSV, or image artifacts. Document Intelligence Agent extracts metadata while human reviewers retain validation authority."
        actions={
          hasPermission('evidence:upload') && (
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <FileUp className="w-4 h-4" /> Upload Evidence / Audit Report
            </Button>
          )
        }
      />

      {uploadResult && (
        <div className="enterprise-card p-4 mb-4 border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20 text-xs space-y-1">
          <div className="font-semibold text-sm">
            Uploaded {uploadResult.evidence.evidenceCode}: {uploadResult.evidence.originalName}
          </div>
          <div>
            Validation Status: <StatusBadge value={uploadResult.evidence.validationStatus} /> (Human
            approval still required)
          </div>
          {uploadResult.evidence.aiEvaluation && (
            <div>AI Summary: {uploadResult.evidence.aiEvaluation.summary}</div>
          )}
          {uploadResult.persistedExtractedFindings?.length > 0 && (
            <div className="text-amber-700 dark:text-amber-300 font-medium">
              Document Intelligence extracted findings for review:{' '}
              {uploadResult.persistedExtractedFindings.join(', ')}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div className="enterprise-card p-3 text-xs">
          <div className="text-[var(--color-secondary)]">Total Evidence Documents</div>
          <div className="text-xl font-bold mt-0.5">{data.total}</div>
        </div>
        <div className="enterprise-card p-3 text-xs">
          <div className="text-[var(--color-secondary)]">Expired Documents</div>
          <div className="text-xl font-bold text-red-600 mt-0.5">
            {data.diagnostics?.expiredCount || 0}
          </div>
        </div>
        <div className="enterprise-card p-3 text-xs">
          <div className="text-[var(--color-secondary)]">Controls Missing Evidence</div>
          <div className="text-xl font-bold text-amber-600 mt-0.5">
            {data.diagnostics?.missingEvidenceControlsCount || 0}
          </div>
        </div>
      </div>

      <div className="enterprise-card p-3 mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search evidence code, title, filename..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Validation Statuses</option>
          {[
            'Pending Review',
            'AI Evaluated - Pending Human Approval',
            'Approved',
            'Rejected',
            'Expired',
          ].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        rows={data.items}
        columns={[
          { key: 'code', header: 'ID', sortValue: (r: any) => r.evidenceCode, render: (r: any) => <span className="font-semibold text-[#243B64]">{r.evidenceCode}</span> },
          {
            key: 'title',
            header: 'Document',
            sortValue: (r: any) => r.title,
            render: (r: any) => (
              <div>
                <div className="font-medium">{r.title}</div>
                <div className="text-xs text-[var(--color-secondary)]">{r.originalName}</div>
              </div>
            ),
          },
          {
            key: 'controls',
            header: 'Controls',
            render: (r: any) =>
              (r.controlIds || []).map((c: any) => c.controlCode).join(', ') || 'Unlinked',
          },
          {
            key: 'ai',
            header: 'AI Advisory',
            render: (r: any) =>
              r.aiEvaluation ? (
                <span className="text-xs text-[var(--color-secondary)]">
                  {r.aiEvaluation.relevant ? 'Relevant' : 'Unclear'} ·{' '}
                  {Math.round((r.aiEvaluation.confidence || 0) * 100)}%
                </span>
              ) : (
                '—'
              ),
          },
          {
            key: 'status',
            header: 'Validation',
            sortValue: (r: any) => r.validationStatus,
            render: (r: any) => <StatusBadge value={r.validationStatus} />,
          },
          {
            key: 'actions',
            header: 'Human Sign-Off',
            render: (r: any) =>
              hasPermission('evidence:validate') && r.validationStatus !== 'Approved' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => validateEvidence.mutate({ id: r._id, status: 'Approved' })}
                    className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                    title="Approve Evidence"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => validateEvidence.mutate({ id: r._id, status: 'Rejected' })}
                    className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    title="Reject Evidence"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[var(--color-secondary)]">
                  {r.validatedBy?.name || '—'}
                </span>
              ),
          },
        ]}
      />

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Evidence or Audit Report">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            uploadEvidence.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Evidence Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Historical Q4 ISO 27001 Audit Report"
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Link to Control (Optional)</label>
            <select
              value={selectedControlId}
              onChange={(e) => setSelectedControlId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            >
              <option value="">Auto-detect via Document Intelligence</option>
              {(controlsData?.items || []).map((c: any) => (
                <option key={c._id} value={c._id}>
                  {c.controlCode} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              File (PDF, DOCX, XLSX, CSV, PNG, JPG, TXT)
            </label>
            <input
              type="file"
              required
              accept=".pdf,.docx,.xlsx,.csv,.png,.jpg,.jpeg,.txt"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isHistorical}
              onChange={(e) => setIsHistorical(e.target.checked)}
            />
            This is a previous/historical audit report (ingest findings into Audit Memory)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={uploadEvidence.isPending}>
              {uploadEvidence.isPending ? 'Processing...' : 'Upload & Analyze'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
