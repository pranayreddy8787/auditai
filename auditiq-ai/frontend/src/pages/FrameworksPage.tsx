import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, Modal, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const FrameworksPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [jsonInput, setJsonInput] = useState(
    JSON.stringify(
      {
        code: 'HIPAA',
        name: 'HIPAA Security Rule (Verified Import)',
        version: '2024',
        authority: 'U.S. HHS',
        description: 'Structured administrative, physical, and technical safeguards.',
        isVerifiedContent: true,
        requirements: [
          {
            requirementCode: '164.312(a)(1)',
            domain: 'Technical Safeguards',
            title: 'Access Control',
            description: 'Implement technical policies and procedures for electronic PHI access.',
          },
        ],
      },
      null,
      2
    )
  );
  const [importErr, setImportErr] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['frameworks'],
    queryFn: async () => (await api.get('/frameworks')).data,
  });

  const importFw = useMutation({
    mutationFn: async () => {
      const parsed = JSON.parse(jsonInput);
      return (await api.post('/frameworks/import', parsed)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['frameworks'] });
      setModalOpen(false);
      setImportErr('');
    },
    onError: (err: any) => {
      setImportErr(err?.response?.data?.error || err.message || 'Import failed');
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load frameworks." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Compliance Frameworks"
        subtitle="Centralized regulatory & standard baselines. Demo frameworks are clearly labeled; import verified official content via JSON."
        actions={
          hasPermission('frameworks:manage') && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Upload className="w-4 h-4" /> Import Verified Framework
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.items.map((fw: any) => (
          <Link
            key={fw._id}
            to={`/frameworks/${fw._id}`}
            className="enterprise-card p-4 hover:border-[#243B64] transition-colors flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#243B64]/10 text-[#243B64] dark:text-blue-300">
                  {fw.code}
                </span>
                <StatusBadge value={fw.complianceStatus} />
              </div>
              <h3 className="text-sm font-semibold mb-1">{fw.name}</h3>
              <p className="text-xs text-[var(--color-secondary)] line-clamp-2 mb-3">
                {fw.description}
              </p>
            </div>
            <div className="space-y-2 pt-3 border-t border-[var(--color-border)] text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--color-secondary)]">Compliance Score</span>
                <strong>{fw.metrics.compliancePercent}%</strong>
              </div>
              <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#243B64]"
                  style={{ width: `${fw.metrics.compliancePercent}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-[var(--color-secondary)]">
                <span>
                  {fw.metrics.mappedCount}/{fw.metrics.totalRequirements} Reqs Mapped
                </span>
                <span>{fw.sourceType}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Import Verified Framework Content (JSON)">
        <div className="space-y-3">
          <p className="text-xs text-[var(--color-secondary)]">
            Paste structured verified framework JSON (ISO 27001, SOC 2, NIST 800-53, HIPAA, SOX, etc.).
          </p>
          <textarea
            rows={12}
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            className="w-full p-2.5 font-mono text-xs border border-[var(--color-border)] rounded-md"
          />
          {importErr && <div className="text-xs text-red-600">{importErr}</div>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => importFw.mutate()} disabled={importFw.isPending}>
              Import Framework
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
