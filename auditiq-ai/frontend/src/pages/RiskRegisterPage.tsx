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

const CATEGORIES = [
  'Operational Risk',
  'Financial Risk',
  'Cybersecurity Risk',
  'Regulatory Risk',
  'Third-Party Risk',
  'Data Privacy Risk',
  'Strategic Risk',
];

function cellColor(score: number): string {
  if (score >= 17) return 'bg-red-100 border-red-300 text-red-900 dark:bg-red-950/70 dark:text-red-200';
  if (score >= 10) return 'bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200';
  if (score >= 5) return 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200';
  return 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200';
}

export const RiskRegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [selectedCell, setSelectedCell] = useState<any>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'Cybersecurity Risk',
    description: '',
    likelihood: 4,
    impact: 4,
    residualLikelihood: 3,
    residualImpact: 4,
    mitigationStrategy: '',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['risks', search, category, level],
    queryFn: async () =>
      (await api.get('/risks', { params: { search, category, level, limit: 100 } })).data,
  });

  const createRisk = useMutation({
    mutationFn: async () => (await api.post('/risks', form)).data,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['risks'] });
      setModalOpen(false);
      navigate(`/risks/${res.risk._id}`);
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load risk register." onRetry={() => refetch()} />;

  const { items, heatmap } = data;

  return (
    <div>
      <PageHeader
        title="Enterprise Risk Register"
        subtitle="Identify, categorize, score inherent vs. residual risk, and inspect the interactive 5×5 risk heatmap."
        actions={
          hasPermission('risks:manage') && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-4 h-4" /> Log New Risk
            </Button>
          )
        }
      />

      {/* Interactive 5x5 Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
        <div className="enterprise-card p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Interactive 5×5 Residual Risk Heatmap</h2>
            <span className="text-xs text-[var(--color-secondary)]">Click any cell to drill down</span>
          </div>
          <div className="grid grid-cols-6 gap-1.5 text-xs">
            <div className="flex items-center justify-center font-semibold text-[var(--color-secondary)]">
              L \ I
            </div>
            {[1, 2, 3, 4, 5].map((imp) => (
              <div key={imp} className="text-center font-semibold text-[var(--color-secondary)] py-1">
                Impact {imp}
              </div>
            ))}
            {[5, 4, 3, 2, 1].map((lik) => (
              <React.Fragment key={lik}>
                <div className="flex items-center justify-center font-semibold text-[var(--color-secondary)]">
                  L{lik}
                </div>
                {[1, 2, 3, 4, 5].map((imp) => {
                  const cell = heatmap.find((c: any) => c.likelihood === lik && c.impact === imp);
                  const score = lik * imp;
                  return (
                    <button
                      key={`${lik}-${imp}`}
                      type="button"
                      onClick={() => setSelectedCell(cell)}
                      className={`h-12 rounded border flex flex-col items-center justify-center transition-transform hover:scale-[1.02] cursor-pointer ${cellColor(
                        score
                      )}`}
                    >
                      <span className="font-bold text-sm">{cell?.count || 0}</span>
                      <span className="text-[10px] opacity-75">Score {score}</span>
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-2">Heatmap Cell Drilldown</h2>
          {!selectedCell ? (
            <p className="text-xs text-[var(--color-secondary)]">
              Select a cell on the 5×5 matrix to inspect risks at that likelihood and impact rating.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--color-secondary)]">
                Likelihood {selectedCell.likelihood} × Impact {selectedCell.impact} (Score{' '}
                {selectedCell.likelihood * selectedCell.impact})
              </div>
              {selectedCell.risks.length === 0 ? (
                <p className="text-xs text-[var(--color-secondary)]">No risks in this cell.</p>
              ) : (
                selectedCell.risks.map((r: any) => (
                  <button
                    key={r._id}
                    onClick={() => navigate(`/risks/${r._id}`)}
                    className="w-full text-left p-2.5 rounded border border-[var(--color-border)] hover:border-[#243B64] text-xs cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{r.riskCode}</span>
                      <StatusBadge value={r.riskLevel} />
                    </div>
                    <div className="mt-1">{r.title}</div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="enterprise-card p-3 mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search risks..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="px-3 py-1.5 text-sm rounded-md"
        >
          <option value="">All Levels</option>
          {['Critical', 'High', 'Medium', 'Low'].map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        rows={items}
        onRowClick={(row: any) => navigate(`/risks/${row._id}`)}
        columns={[
          { key: 'riskCode', header: 'Risk ID', sortValue: (r: any) => r.riskCode, render: (r: any) => <span className="font-semibold text-[#243B64]">{r.riskCode}</span> },
          { key: 'title', header: 'Title', sortValue: (r: any) => r.title, render: (r: any) => <span className="font-medium">{r.title}</span> },
          { key: 'category', header: 'Category', sortValue: (r: any) => r.category, render: (r: any) => r.category },
          { key: 'inherent', header: 'Inherent', sortValue: (r: any) => r.inherentScore, render: (r: any) => `${r.inherentScore}/25` },
          { key: 'residual', header: 'Residual', sortValue: (r: any) => r.residualScore, render: (r: any) => <strong>{r.residualScore}/25</strong> },
          { key: 'level', header: 'Level', sortValue: (r: any) => r.riskLevel, render: (r: any) => <StatusBadge value={r.riskLevel} /> },
          { key: 'owner', header: 'Owner', render: (r: any) => r.ownerId?.name || 'Unassigned' },
        ]}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log Enterprise Risk">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRisk.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Risk Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Inherent Likelihood (1-5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={form.likelihood}
                onChange={(e) => setForm({ ...form, likelihood: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Inherent Impact (1-5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={form.impact}
                onChange={(e) => setForm({ ...form, impact: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Mitigation Strategy</label>
            <textarea
              required
              rows={2}
              value={form.mitigationStrategy}
              onChange={(e) => setForm({ ...form, mitigationStrategy: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRisk.isPending}>
              Save Risk
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
