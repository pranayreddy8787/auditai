import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const ControlDetailPage: React.FC = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [testForm, setTestForm] = useState({
    testingPeriod: 'FY2026 Q4',
    methodologyUsed: 'Automated telemetry inspection + 25-sample walkthrough',
    sampleSize: 25,
    exceptionsFound: 0,
    result: 'Effective',
    notes: '',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['control', id],
    queryFn: async () => (await api.get(`/controls/${id}`)).data,
  });

  const recordTest = useMutation({
    mutationFn: async () => (await api.post(`/controls/${id}/tests`, testForm)).data,
    onSuccess: () => {
      setTestForm({ ...testForm, notes: '' });
      queryClient.invalidateQueries({ queryKey: ['control', id] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Control not found." onRetry={() => refetch()} />;

  const { control, tests, evidence, findings } = data;

  return (
    <div>
      <PageHeader
        title={`${control.controlCode} — ${control.name}`}
        subtitle={`Category: ${control.category} · Owner: ${control.ownerId?.name || 'Unassigned'} · Frequency: ${control.testingFrequency}`}
        actions={<StatusBadge value={control.status} />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="enterprise-card p-4 space-y-2 text-sm">
            <h2 className="font-semibold">Control Definition</h2>
            <p className="text-[var(--color-secondary)]">{control.description}</p>
            <p className="text-xs">
              <strong>Objective:</strong> {control.objective}
            </p>
            <p className="text-xs">
              <strong>Methodology:</strong> {control.testingMethodology}
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {(control.relatedFrameworks || []).map((fw: any) => (
                <Link
                  key={fw._id}
                  to={`/frameworks/${fw._id}`}
                  className="px-2 py-0.5 text-xs rounded bg-slate-100 dark:bg-slate-800 hover:underline"
                >
                  {fw.code}
                </Link>
              ))}
            </div>
          </div>

          <div className="enterprise-card p-4">
            <h2 className="text-sm font-semibold mb-3">Historical Testing Timeline ({tests.length})</h2>
            <div className="space-y-2.5">
              {tests.map((t: any) => (
                <div key={t._id} className="p-3 rounded border border-[var(--color-border)] text-xs">
                  <div className="flex items-center justify-between font-semibold mb-1">
                    <span>
                      {t.testingPeriod} · {new Date(t.testedAt).toLocaleDateString()}
                    </span>
                    <StatusBadge value={t.result} />
                  </div>
                  <p className="text-[var(--color-secondary)]">{t.notes}</p>
                  <div className="text-[11px] text-[var(--color-secondary)] mt-1">
                    Tester: {t.testerId?.name || 'Auditor'} · Sample: {t.sampleSize} · Exceptions:{' '}
                    {t.exceptionsFound}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="enterprise-card p-4">
              <h2 className="text-sm font-semibold mb-2">Linked Evidence ({evidence.length})</h2>
              <div className="space-y-2 text-xs">
                {evidence.map((e: any) => (
                  <div key={e._id} className="p-2 rounded border border-[var(--color-border)] flex justify-between items-center">
                    <span className="truncate">{e.evidenceCode}: {e.originalName}</span>
                    <StatusBadge value={e.validationStatus} />
                  </div>
                ))}
              </div>
            </div>
            <div className="enterprise-card p-4">
              <h2 className="text-sm font-semibold mb-2">Linked Findings ({findings.length})</h2>
              <div className="space-y-2 text-xs">
                {findings.map((f: any) => (
                  <Link
                    key={f._id}
                    to={`/findings/${f._id}`}
                    className="block p-2 rounded border border-[var(--color-border)] hover:border-[#243B64]"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{f.findingCode}</span>
                      <StatusBadge value={f.remediationStatus} />
                    </div>
                    <div className="truncate mt-0.5">{f.title}</div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="enterprise-card p-4 h-fit">
          <h2 className="text-sm font-semibold mb-3">Execute Control Test</h2>
          {hasPermission('controls:test') ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                recordTest.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium mb-1">Testing Period</label>
                <input
                  required
                  value={testForm.testingPeriod}
                  onChange={(e) => setTestForm({ ...testForm, testingPeriod: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Test Result</label>
                <select
                  value={testForm.result}
                  onChange={(e) => setTestForm({ ...testForm, result: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                >
                  {['Effective', 'Partially Effective', 'Ineffective'].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Sample Size</label>
                  <input
                    type="number"
                    min={1}
                    value={testForm.sampleSize}
                    onChange={(e) => setTestForm({ ...testForm, sampleSize: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Exceptions</label>
                  <input
                    type="number"
                    min={0}
                    value={testForm.exceptionsFound}
                    onChange={(e) =>
                      setTestForm({ ...testForm, exceptionsFound: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Testing Notes</label>
                <textarea
                  required
                  rows={3}
                  value={testForm.notes}
                  onChange={(e) => setTestForm({ ...testForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 text-sm border border-[var(--color-border)] rounded-md"
                />
              </div>
              <Button type="submit" size="sm" className="w-full" disabled={recordTest.isPending}>
                Submit Test Record
              </Button>
            </form>
          ) : (
            <p className="text-xs text-[var(--color-secondary)]">Testing restricted to Auditors/Managers.</p>
          )}
        </div>
      </div>
    </div>
  );
};
