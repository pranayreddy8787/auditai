import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button, ErrorState, LoadingState, PageHeader } from '../components/ui/Primitives';

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [headquarters, setHeadquarters] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: async () => (await api.get('/organization')).data,
  });

  useEffect(() => {
    if (data?.organization) {
      setName(data.organization.name);
      setIndustry(data.organization.industry);
      setHeadquarters(data.organization.headquarters);
    }
  }, [data]);

  const saveOrg = useMutation({
    mutationFn: async () =>
      (await api.patch('/organization', { name, industry, headquarters })).data,
    onSuccess: () => {
      setSavedMsg('Organization settings saved.');
      queryClient.invalidateQueries({ queryKey: ['organization-settings'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load settings." onRetry={() => refetch()} />;

  const org = data.organization;

  return (
    <div>
      <PageHeader
        title="Organization Settings"
        subtitle="Configure tenant profile, readiness weights, notification channels, and AI governance guardrails."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="enterprise-card p-5">
          <h2 className="text-sm font-semibold mb-4">Organization Profile</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveOrg.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-medium mb-1">Organization Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!hasPermission('org:manage')}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Industry</label>
              <input
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                disabled={!hasPermission('org:manage')}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Headquarters</label>
              <input
                value={headquarters}
                onChange={(e) => setHeadquarters(e.target.value)}
                disabled={!hasPermission('org:manage')}
                className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
              />
            </div>
            {savedMsg && <div className="text-xs text-emerald-600">{savedMsg}</div>}
            {hasPermission('org:manage') && (
              <Button type="submit" size="sm">
                Save Profile
              </Button>
            )}
          </form>
        </div>

        <div className="enterprise-card p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold">Configured Regulatory Sources</h2>
          {(org.regulatorySources || []).map((s: any, idx: number) => (
            <div key={idx} className="p-2.5 rounded border border-[var(--color-border)]">
              <div className="font-semibold">{s.name}</div>
              <div className="text-[var(--color-secondary)]">
                {s.jurisdiction} · {s.url}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
