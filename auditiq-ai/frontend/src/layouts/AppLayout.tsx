import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  CheckSquare,
  ClipboardCheck,
  FileCheck2,
  FolderLock,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Scale,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../services/api';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Executive Dashboard', icon: LayoutDashboard },
      { to: '/readiness', label: 'Audit Readiness', icon: Gauge },
      { to: '/copilot', label: 'AuditIQ Copilot', icon: Bot },
    ],
  },
  {
    label: 'GRC Operations',
    items: [
      { to: '/audits', label: 'Audit Management', icon: ClipboardCheck },
      { to: '/risks', label: 'Risk Register', icon: ShieldAlert },
      { to: '/frameworks', label: 'Compliance Frameworks', icon: Shield },
      { to: '/controls', label: 'Control Library', icon: CheckSquare },
      { to: '/evidence', label: 'Evidence Repository', icon: FolderLock },
      { to: '/findings', label: 'Findings Management', icon: AlertTriangle },
      { to: '/remediation', label: 'Remediation Center', icon: FileCheck2 },
      { to: '/regulatory', label: 'Regulatory Intelligence', icon: Scale },
    ],
  },
  {
    label: 'Reporting & Governance',
    items: [
      { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
      { to: '/notifications', label: 'Notification Center', icon: Bell },
      { to: '/governance', label: 'AI Governance & Logs', icon: Activity },
      { to: '/users', label: 'User Management', icon: Users },
      { to: '/settings', label: 'Organization Settings', icon: Settings },
    ],
  },
];

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const { data: notifData } = useQuery({
    queryKey: ['notifications-badge'],
    queryFn: async () => (await api.get('/notifications')).data,
    refetchInterval: 30000,
  });

  const unreadCount = notifData?.unreadCount || 0;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    navigate(`/copilot?q=${encodeURIComponent(globalSearch.trim())}`);
    setGlobalSearch('');
  };

  return (
    <div className="min-h-screen flex bg-[var(--color-bg)] text-[var(--color-text)]">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[var(--color-surface)] border-r border-[var(--color-border)] flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--color-border)]">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#243B64] text-white flex items-center justify-center font-bold text-sm">
              AQ
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#243B64] dark:text-slate-100">
                AUDITIQ AI
              </div>
              <div className="text-[10px] text-[var(--color-secondary)] leading-none">
                Enterprise GRC Intelligence
              </div>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[var(--color-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-secondary)]">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.to === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-md text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#243B64] text-white'
                          : 'text-[var(--color-secondary)] hover:text-[var(--color-text)] hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.to === '/notifications' && unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-red-600 text-white">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[var(--color-border)] text-xs">
          <div className="font-medium text-[var(--color-text)] truncate">
            {user?.organizationName || 'Organization Workspace'}
          </div>
          <div className="text-[var(--color-secondary)] truncate mt-0.5">Enterprise Tenant</div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-[var(--color-surface)] border-b border-[var(--color-border)] px-4 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[var(--color-border)]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <form onSubmit={handleSearchSubmit} className="relative flex-1">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Ask AuditIQ Copilot or search controls, risks, findings..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              title="Toggle light/dark theme"
              className="p-2 rounded-md border border-[var(--color-border)] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <Link
              to="/notifications"
              className="relative p-2 rounded-md border border-[var(--color-border)] hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] flex items-center justify-center font-bold">
                  {unreadCount}
                </span>
              )}
            </Link>
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-[var(--color-border)]">
              <div className="text-right">
                <div className="text-xs font-semibold leading-tight">{user?.name}</div>
                <div className="text-[11px] text-[var(--color-secondary)] leading-tight">
                  {user?.role}
                </div>
              </div>
              <button
                onClick={logout}
                title="Sign out"
                className="p-1.5 rounded-md text-[var(--color-secondary)] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
