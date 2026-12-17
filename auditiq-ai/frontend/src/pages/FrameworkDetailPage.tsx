import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const FrameworkDetailPage: React.FC = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['framework', id],
    queryFn: async () => (await api.get(`/frameworks/${id}`)).data,
  });

  const updateReq = useMutation({
    mutationFn: async ({ reqId, assessmentStatus }: { reqId: string; assessmentStatus: string }) =>
      (await api.patch(`/frameworks/requirements/${reqId}`, { assessmentStatus })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['framework', id] }),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Framework not found." onRetry={() => refetch()} />;

  const { framework, requirements } = data;

  return (
    <div>
      <PageHeader
        title={`${framework.code} — ${framework.name}`}
        subtitle={`Authority: ${framework.authority} · Version: ${framework.version} · Source: ${framework.sourceType}`}
        actions={<StatusBadge value={framework.complianceStatus} />}
      />

      <div className="enterprise-card overflow-hidden">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-[var(--color-border)] text-xs uppercase text-[var(--color-secondary)]">
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Domain</th>
              <th className="px-4 py-3">Requirement</th>
              <th className="px-4 py-3">Mapped Controls</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {requirements.map((r: any) => (
              <tr key={r._id}>
                <td className="px-4 py-3 font-semibold text-xs text-[#243B64]">{r.requirementCode}</td>
                <td className="px-4 py-3 text-xs">{r.domain}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-xs">{r.title}</div>
                  <div className="text-xs text-[var(--color-secondary)] mt-0.5">{r.description}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(r.mappedControlIds || []).map((c: any) => (
                      <Link
                        key={c._id}
                        to={`/controls/${c._id}`}
                        className="px-2 py-0.5 text-[11px] rounded border border-[var(--color-border)] hover:border-[#243B64]"
                      >
                        {c.controlCode}
                      </Link>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3">
                  {hasPermission('frameworks:manage') ? (
                    <select
                      value={r.assessmentStatus}
                      onChange={(e) =>
                        updateReq.mutate({ reqId: r._id, assessmentStatus: e.target.value })
                      }
                      className="px-2 py-1 text-xs rounded"
                    >
                      {['Met', 'Partially Met', 'Gap Identified', 'Not Assessed'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <StatusBadge value={r.assessmentStatus} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
