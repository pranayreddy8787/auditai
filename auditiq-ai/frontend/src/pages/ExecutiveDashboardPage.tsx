import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Bot, CheckCircle2, Clock, FileWarning, Shield } from 'lucide-react';
import { api } from '../services/api';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/ui/Primitives';

const RISK_COLORS: Record<string, string> = {
  Critical: '#DC2626',
  High: '#D97706',
  Medium: '#243B64',
  Low: '#16A34A',
};

export const ExecutiveDashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get('/dashboard')).data,
  });

  const runRiskScan = useMutation({
    mutationFn: async () => (await api.post('/ai/risk-detection/analyze', {})).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (isLoading) return <LoadingState label="Calculating live database GRC metrics..." />;
  if (error || !data) return <ErrorState message="Failed to load dashboard metrics." onRetry={() => refetch()} />;

  const { kpis, charts, upcomingAuditDeadlines, recentAIAlerts, recentActivities } = data;

  const kpiCards = [
    { label: 'Overall Compliance', value: `${kpis.overallComplianceScore}%`, icon: Shield, tone: 'text-[#243B64]', to: '/frameworks' },
    { label: 'Audit Readiness Score', value: `${kpis.auditReadinessScore}%`, icon: CheckCircle2, tone: 'text-emerald-600', to: '/readiness' },
    { label: 'Active Audits', value: kpis.totalActiveAudits, icon: Activity, tone: 'text-[#243B64]', to: '/audits' },
    { label: 'Completed Audits', value: kpis.completedAudits, icon: CheckCircle2, tone: 'text-emerald-600', to: '/audits' },
    { label: 'Open Findings', value: kpis.openAuditFindings, icon: AlertTriangle, tone: 'text-amber-600', to: '/findings' },
    { label: 'Critical Risks', value: kpis.criticalRisks, icon: AlertTriangle, tone: 'text-red-600', to: '/risks' },
    { label: 'Controls Due Testing', value: kpis.controlsRequiringTesting, icon: Clock, tone: 'text-amber-600', to: '/controls' },
    { label: 'Overdue Remediation', value: kpis.overdueRemediationTasks, icon: Clock, tone: 'text-red-600', to: '/remediation' },
    { label: 'Missing Evidence', value: kpis.missingEvidence, icon: FileWarning, tone: 'text-amber-600', to: '/evidence' },
    { label: 'Upcoming Deadlines (30d)', value: kpis.upcomingAuditDeadlinesCount, icon: Clock, tone: 'text-[#243B64]', to: '/audits' },
  ];

  return (
    <div>
      <PageHeader
        title="Executive GRC Dashboard"
        subtitle="Real-time compliance, audit readiness, and persistent audit memory metrics computed from live database records."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runRiskScan.mutate()}
              disabled={runRiskScan.isPending}
            >
              <Bot className="w-3.5 h-3.5" />
              {runRiskScan.isPending ? 'Scanning...' : 'Run AI Risk Detection'}
            </Button>
            <Link to="/audits">
              <Button size="sm">Manage Audits</Button>
            </Link>
          </>
        }
      />

      {/* 10 KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              to={c.to}
              className="enterprise-card p-3.5 hover:border-[#243B64] transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-[var(--color-secondary)] mb-1.5">
                <span className="truncate">{c.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${c.tone}`} />
              </div>
              <div className="text-2xl font-bold tracking-tight text-[var(--color-text)]">
                {c.value}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="enterprise-card p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Compliance Trend (Historical Control Tests)</h2>
            <span className="text-xs text-[var(--color-secondary)]">Calculated from ControlTests</span>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.complianceTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="complianceScore"
                  name="Compliance %"
                  stroke="#243B64"
                  fill="#243B64"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Risk Distribution by Level</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.riskDistribution}
                  dataKey="count"
                  nameKey="level"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={78}
                  paddingAngle={2}
                >
                  {charts.riskDistribution.map((entry: any) => (
                    <Cell key={entry.level} fill={RISK_COLORS[entry.level] || '#667085'} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-3 text-xs mt-1">
            {charts.riskDistribution.map((r: any) => (
              <span key={r.level} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: RISK_COLORS[r.level] }}
                />
                {r.level}: <strong>{r.count}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Findings by Severity (Open vs Resolved)</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.findingsBySeverity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" />
                <XAxis dataKey="severity" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="open" name="Open" fill="#DC2626" radius={[3, 3, 0, 0]} />
                <Bar dataKey="resolved" name="Resolved" fill="#16A34A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Audit Progress</h2>
          <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
            {charts.auditProgress.map((a: any) => (
              <div key={a.auditCode}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium truncate max-w-[200px]" title={a.title}>
                    {a.auditCode} — {a.title}
                  </span>
                  <span className="text-[var(--color-secondary)]">{a.progressPercent}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#243B64] rounded-full"
                    style={{ width: `${a.progressPercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="enterprise-card p-4">
          <h2 className="text-sm font-semibold mb-3">Remediation Status</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.remediationStatusBreakdown} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E7EC" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="status" type="category" width={110} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Tasks" fill="#243B64" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Panels: AI Alerts, Upcoming Deadlines, Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="enterprise-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Recent AI Alerts & Memory Signals</h2>
            <Link to="/governance" className="text-xs text-[#243B64] hover:underline">
              Review queue
            </Link>
          </div>
          <div className="space-y-2.5">
            {recentAIAlerts.length === 0 ? (
              <p className="text-xs text-[var(--color-secondary)]">No AI alerts recorded yet.</p>
            ) : (
              recentAIAlerts.map((al: any) => (
                <div
                  key={al._id}
                  className="p-2.5 rounded border border-[var(--color-border)] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--color-text)] truncate">
                      {al.title}
                    </span>
                    <StatusBadge value={al.riskLevel} />
                  </div>
                  <p className="text-[var(--color-secondary)] line-clamp-2">{al.reasoning}</p>
                  <div className="flex items-center justify-between text-[11px] text-[var(--color-secondary)]">
                    <span>{al.agentName}</span>
                    <StatusBadge value={al.approvalStatus} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="enterprise-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Upcoming Audit Deadlines</h2>
            <Link to="/audits" className="text-xs text-[#243B64] hover:underline">
              All audits
            </Link>
          </div>
          <div className="space-y-2.5">
            {upcomingAuditDeadlines.length === 0 ? (
              <p className="text-xs text-[var(--color-secondary)]">No audit deadlines in next 30 days.</p>
            ) : (
              upcomingAuditDeadlines.map((a: any) => (
                <Link
                  key={a._id}
                  to={`/audits/${a._id}`}
                  className="block p-2.5 rounded border border-[var(--color-border)] hover:border-[#243B64] text-xs"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold">{a.auditCode}</span>
                    <StatusBadge value={a.status} />
                  </div>
                  <div className="text-[var(--color-text)] truncate">{a.title}</div>
                  <div className="text-[var(--color-secondary)] mt-1">
                    Target End: {new Date(a.targetEndDate).toLocaleDateString()} · Manager:{' '}
                    {a.auditManagerId?.name || 'N/A'}
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        <div className="enterprise-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Recent Organizational Activity</h2>
            <Link to="/governance" className="text-xs text-[#243B64] hover:underline">
              Full log
            </Link>
          </div>
          <div className="space-y-2">
            {recentActivities.map((act: any) => (
              <div
                key={act._id}
                className="text-xs pb-2 border-b border-[var(--color-border)] last:border-none"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--color-text)]">{act.action}</span>
                  <span className="text-[11px] text-[var(--color-secondary)]">
                    {new Date(act.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-[var(--color-secondary)] mt-0.5 line-clamp-2">{act.details}</p>
                <span className="text-[11px] text-[var(--color-secondary)]">
                  Actor: {act.actorName} ({act.actorRole})
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
