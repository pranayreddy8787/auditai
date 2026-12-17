import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Repeat, Search } from 'lucide-react';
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

export const FindingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('');
  const [onlyRecurring, setOnlyRecurring] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    severity: 'High',
    rootCause: '',
    businessImpact: '',
    correctiveAction: '',
    controlId: '',
    targetCompletionDate: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['findings', search, severity, onlyRecurring],
    queryFn: async () =>
      (
        await api.get('/findings', {
          params: {
            search,
            severity,
            isRecurring: onlyRecurring ? 'true' : undefined,
            limit: 100,
          },
        })
      ).data,
  });

  const { data: controlsData } = useQuery({
    queryKey: ['controls-mini'],
    queryFn: async () => (await api.get('/controls', { params: { limit: 100 } })).data,
  });

  const createFinding = useMutation({
    mutationFn: async () => (await api.post('/findings', form)).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['findings'] });
      setModalOpen(false);
      navigate(`/findings/${res.finding._id}`);
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load findings." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Audit Findings & Recurrence Memory"
        subtitle="Track findings, root causes, human approvals, and recurring control failures identified by Persistent Audit Memory."
        actions={
          hasPermission('findings:create') && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> Log Finding
            </Button>
          )
        }
      />

      <div className="enterprise-card p-3 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search finding ID or title..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
          />
        </div>
        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Severities</option>
          {['Critical', 'High', 'Medium', 'Low'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={onlyRecurring}
            onChange={(e) => setOnlyRecurring(e.target.checked)}
          />
          Recurring Only
        </label>
      </div>

      <DataTable
        rows={data.items}
        onRowClick={(r: any) => navigate(`/findings/${r._id}`)}
        columns={[
          {
            key: 'code',
            header: 'Finding ID',
            sortValue: (r: any) => r.findingCode,
            render: (r: any) => (
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-[#243B64]">{r.findingCode}</span>
                {r.isRecurring && (
                  <span
                    title="Recurring Failure Detected by Audit Memory"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-semibold"
                  >
                    <Repeat className="w-3 h-3" /> Recurring
                  </span>
                )}
              </div>
            ),
          },
          { key: 'title', header: 'Title', sortValue: (r: any) => r.title, render: (r: any) => <span className="font-medium">{r.title}</span> },
          { key: 'control', header: 'Control', render: (r: any) => r.controlId?.controlCode || '—' },
          { key: 'severity', header: 'Severity', sortValue: (r: any) => r.severity, render: (r: any) => <StatusBadge value={r.severity} /> },
          { key: 'status', header: 'Remediation', sortValue: (r: any) => r.remediationStatus, render: (r: any) => <StatusBadge value={r.remediationStatus} /> },
          { key: 'approval', header: 'Approval', render: (r: any) => <StatusBadge value={r.approvalStatus} /> },
          { key: 'owner', header: 'Owner', render: (r: any) => r.assignedOwnerId?.name || 'Unassigned' },
        ]}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Audit Finding">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createFinding.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Finding Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Severity</label>
              <select
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              >
                {['Critical', 'High', 'Medium', 'Low'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Related Control</label>
              <select
                value={form.controlId}
                onChange={(e) => setForm({ ...form, controlId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              >
                <option value="">Select Control</option>
                {(controlsData?.items || []).map((c: any) => (
                  <option key={c._id} value={c._id}>
                    {c.controlCode} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              required
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Root Cause</label>
            <input
              required
              value={form.rootCause}
              onChange={(e) => setForm({ ...form, rootCause: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Business Impact</label>
            <input
              required
              value={form.businessImpact}
              onChange={(e) => setForm({ ...form, businessImpact: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Corrective Action</label>
            <input
              required
              value={form.correctiveAction}
              onChange={(e) => setForm({ ...form, correctiveAction: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Finding</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
