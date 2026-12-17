import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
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

export const ControlsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    objective: '',
    category: 'Identity & Access Management',
    testingFrequency: 'Quarterly',
    testingMethodology: 'Automated config check + 20-item sample walkthrough',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['controls', search, status],
    queryFn: async () =>
      (await api.get('/controls', { params: { search, status, limit: 100 } })).data,
  });

  const createCtrl = useMutation({
    mutationFn: async () => (await api.post('/controls', form)).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['controls'] });
      setModalOpen(false);
      navigate(`/controls/${res.control._id}`);
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load control library." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Centralized Control Library"
        subtitle="Reusable enterprise controls mapped across multiple compliance frameworks with testing schedules."
        actions={
          hasPermission('controls:manage') && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> Add Control
            </Button>
          )
        }
      />

      <div className="enterprise-card p-3 mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search control ID or name..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Statuses</option>
          {['Effective', 'Partially Effective', 'Ineffective', 'Not Tested', 'Pending Review'].map(
            (s) => (
              <option key={s} value={s}>
                {s}
              </option>
            )
          )}
        </select>
      </div>

      <DataTable
        rows={data.items}
        onRowClick={(r: any) => navigate(`/controls/${r._id}`)}
        columns={[
          { key: 'code', header: 'Control ID', sortValue: (r: any) => r.controlCode, render: (r: any) => <span className="font-semibold text-[#243B64]">{r.controlCode}</span> },
          { key: 'name', header: 'Control Name', sortValue: (r: any) => r.name, render: (r: any) => <span className="font-medium">{r.name}</span> },
          { key: 'category', header: 'Category', sortValue: (r: any) => r.category, render: (r: any) => r.category },
          {
            key: 'frameworks',
            header: 'Frameworks',
            render: (r: any) => (
              <div className="flex flex-wrap gap-1">
                {(r.relatedFrameworks || []).map((f: any) => (
                  <span key={f._id} className="px-1.5 py-0.5 text-[11px] rounded bg-slate-100 dark:bg-slate-800">
                    {f.code}
                  </span>
                ))}
              </div>
            ),
          },
          { key: 'status', header: 'Status', sortValue: (r: any) => r.status, render: (r: any) => <StatusBadge value={r.status} /> },
          { key: 'freq', header: 'Frequency', render: (r: any) => r.testingFrequency },
          { key: 'owner', header: 'Owner', render: (r: any) => r.ownerId?.name || 'Unassigned' },
        ]}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Enterprise Control">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCtrl.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Control Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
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
            <label className="block text-xs font-medium mb-1">Control Objective</label>
            <input
              required
              value={form.objective}
              onChange={(e) => setForm({ ...form, objective: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Testing Frequency</label>
              <select
                value={form.testingFrequency}
                onChange={(e) => setForm({ ...form, testingFrequency: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              >
                {['Monthly', 'Quarterly', 'Semi-Annual', 'Annual'].map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Control</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
