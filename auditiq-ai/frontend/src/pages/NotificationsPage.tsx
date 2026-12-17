import React from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

export const NotificationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/notifications/${id}/read`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-badge'] });
    },
  });

  const markAllRead = useMutation({
    mutationFn: async () => (await api.post('/notifications/read-all')).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-badge'] });
    },
  });

  const scanAlerts = useMutation({
    mutationFn: async () => (await api.post('/notifications/scan')).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-badge'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load notifications." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="Notification Center"
        subtitle="Real-time alerts for upcoming testing, expired evidence, overdue tasks, critical findings, and recurring failures."
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => scanAlerts.mutate()}>
              <RefreshCw className="w-3.5 h-3.5" /> Run Alert Scan
            </Button>
            <Button size="sm" onClick={() => markAllRead.mutate()}>
              <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
            </Button>
          </>
        }
      />

      <div className="space-y-2.5">
        {data.items.map((n: any) => (
          <div
            key={n._id}
            className={`enterprise-card p-4 flex items-start justify-between gap-4 ${
              !n.isRead ? 'border-l-4 border-l-[#243B64]' : 'opacity-80'
            }`}
          >
            <div className="flex items-start gap-3">
              <Bell className="w-4 h-4 text-[#243B64] mt-0.5 shrink-0" />
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">{n.title}</span>
                  <StatusBadge value={n.severity} />
                  <span className="text-[11px] text-[var(--color-secondary)]">{n.type}</span>
                </div>
                <p className="text-[var(--color-secondary)]">{n.message}</p>
                <div className="flex items-center gap-3 text-[11px] text-[var(--color-secondary)]">
                  <span>{new Date(n.createdAt).toLocaleString()}</span>
                  {n.linkPath && (
                    <Link to={n.linkPath} className="text-[#243B64] hover:underline font-medium">
                      Inspect Record →
                    </Link>
                  )}
                </div>
              </div>
            </div>
            {!n.isRead && (
              <Button size="sm" variant="secondary" onClick={() => markRead.mutate(n._id)}>
                Mark Read
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
