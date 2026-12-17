import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives';

export const AuditManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    auditType: 'Internal',
    objectives: '',
    scope: '',
    status: 'Planned',
    startDate: new Date().toISOString().slice(0, 10),
    targetEndDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['audits', search, status],
    queryFn: async () =>
      (await api.get('/audits', { params: { search, status, limit: 100 } })).data,
  });

  const createAudit = useMutation({
    mutationFn: async () => (await api.post('/audits', form)).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['audits'] });
      setModalOpen(false);
      navigate(`/audits/${res.audit._id}`);
    },
  });

  const items = data?.items || [];

  return (
    <div>
      <PageHeader
        title="Audit Management"
        subtitle="Plan, execute, review, and archive internal, external, regulatory, and vendor audits."
        actions={
          hasPermission('audits:create') && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> New Audit Project
            </Button>
          )
        }
      />

      <div className="enterprise-card p-3 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit code, title, or scope..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Statuses</option>
          {['Draft', 'Planned', 'In Progress', 'Under Review', 'Completed', 'Archived'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message="Unable to load audits." onRetry={() => refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="No audits match filters" description="Create a new audit project or adjust filters." />
      ) : (
        <DataTable
          rows={items}
          onRowClick={(row: any) => navigate(`/audits/${row._id}`)}
          columns={[
            {
              key: 'auditCode',
              header: 'Audit ID',
              sortValue: (r: any) => r.auditCode,
              render: (r: any) => <span className="font-semibold text-[#243B64]">{r.auditCode}</span>,
            },
            {
              key: 'title',
              header: 'Title',
              sortValue: (r: any) => r.title,
              render: (r: any) => <span className="font-medium">{r.title}</span>,
            },
            {
              key: 'auditType',
              header: 'Type',
              sortValue: (r: any) => r.auditType,
              render: (r: any) => r.auditType,
            },
            {
              key: 'status',
              header: 'Status',
              sortValue: (r: any) => r.status,
              render: (r: any) => <StatusBadge value={r.status} />,
            },
            {
              key: 'progress',
              header: 'Progress',
              sortValue: (r: any) => r.progressPercent,
              render: (r: any) => (
                <div className="flex items-center gap-2 min-w-[100px]">
                  <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#243B64]"
                      style={{ width: `${r.progressPercent}%` }}
                    />
                  </div>
                  <span className="text-xs">{r.progressPercent}%</span>
                </div>
              ),
            },
            {
              key: 'manager',
              header: 'Audit Manager',
              render: (r: any) => r.auditManagerId?.name || 'Unassigned',
            },
            {
              key: 'targetEndDate',
              header: 'Target End',
              sortValue: (r: any) => r.targetEndDate,
              render: (r: any) => new Date(r.targetEndDate).toLocaleDateString(),
            },
          ]}
        />
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create New Audit Project">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createAudit.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Audit Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              placeholder="e.g., FY2026 Q4 Cloud IAM Follow-up Audit"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Audit Type</label>
              <select
                value={form.auditType}
                onChange={(e) => setForm({ ...form, auditType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              >
                <option value="Internal">Internal</option>
                <option value="External">External</option>
                <option value="Regulatory">Regulatory</option>
                <option value="Vendor">Vendor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Initial Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              >
                {['Draft', 'Planned', 'In Progress'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Audit Objectives</label>
            <textarea
              required
              rows={2}
              value={form.objectives}
              onChange={(e) => setForm({ ...form, objectives: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Audit Scope</label>
            <textarea
              required
              rows={2}
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target End Date</label>
              <input
                type="date"
                value={form.targetEndDate}
                onChange={(e) => setForm({ ...form, targetEndDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createAudit.isPending}>
              {createAudit.isPending ? 'Creating...' : 'Create Audit'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
