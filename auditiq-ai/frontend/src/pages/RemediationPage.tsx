import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Search } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  Button,
  DataTable,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives';

export const RemediationPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['remediation', search, status],
    queryFn: async () => (await api.get('/remediation', { params: { search, status } })).data,
  });

  const approveTask = useMutation({
    mutationFn: async (id: string) =>
      (await api.post(`/remediation/${id}/approve`, { decision: 'Approved' })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['remediation'] }),
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      (await api.patch(`/remediation/${id}`, { status: nextStatus })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['remediation'] }),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load remediation tasks." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Remediation Center"
        subtitle="Track corrective actions, validation checklists, due dates, and human approvals for AI-drafted plans."
      />

      <div className="enterprise-card p-3 mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search remediation tasks..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Statuses</option>
          {['Open', 'In Progress', 'Pending Validation', 'Resolved', 'Overdue'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        rows={data.items}
        columns={[
          { key: 'code', header: 'Task ID', sortValue: (r: any) => r.taskCode, render: (r: any) => <span className="font-semibold text-[#243B64]">{r.taskCode}</span> },
          {
            key: 'title',
            header: 'Task',
            render: (r: any) => (
              <div>
                <div className="font-medium">{r.title}</div>
                {r.findingId && (
                  <Link to={`/findings/${r.findingId._id}`} className="text-xs text-[#243B64] hover:underline">
                    Finding {r.findingId.findingCode} ({r.findingId.severity})
                  </Link>
                )}
              </div>
            ),
          },
          { key: 'owner', header: 'Owner', render: (r: any) => r.ownerId?.name || 'Unassigned' },
          { key: 'dueDate', header: 'Due Date', sortValue: (r: any) => r.dueDate, render: (r: any) => new Date(r.dueDate).toLocaleDateString() },
          { key: 'status', header: 'Status', render: (r: any) => <StatusBadge value={r.status} /> },
          { key: 'approval', header: 'Human Approval', render: (r: any) => <StatusBadge value={r.humanApprovalStatus} /> },
          {
            key: 'actions',
            header: 'Actions',
            render: (r: any) => (
              <div className="flex items-center gap-2">
                {r.humanApprovalStatus === 'Pending Approval' && hasPermission('remediation:approve') && (
                  <Button size="sm" onClick={() => approveTask.mutate(r._id)}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </Button>
                )}
                {r.humanApprovalStatus !== 'Pending Approval' &&
                  r.status !== 'Resolved' &&
                  hasPermission('remediation:manage') && (
                    <select
                      value={r.status}
                      onChange={(e) => updateStatus.mutate({ id: r._id, nextStatus: e.target.value })}
                      className="px-2 py-1 text-xs rounded"
                    >
                      {['Open', 'In Progress', 'Pending Validation', 'Resolved'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};
