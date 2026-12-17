import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, LogOut, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/Primitives';

export const OrganizationOnboardingPage: React.FC = () => {
  const { user, setSession, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'create' | 'invite'>(
    searchParams.get('invite') ? 'invite' : 'create'
  );
  const [pendingInvites, setPendingInvites] = useState<any[]>([]);
  const [inviteToken, setInviteToken] = useState(searchParams.get('invite') || '');
  const [orgForm, setOrgForm] = useState({
    organizationName: user?.requestedOrganizationName || '',
    industry: 'Enterprise Technology',
    headquarters: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    department: user?.department || 'Governance & Risk',
    jobTitle: user?.jobTitle || 'Compliance Lead',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user?.onboardingStatus === 'Completed' && user.organizationId) {
      navigate('/');
      return;
    }
    api
      .get('/auth/onboarding/status')
      .then((res) => {
        setPendingInvites(res.data.pendingInvitations || []);
        if (res.data.requestedOrganizationName && !orgForm.organizationName) {
          setOrgForm((prev) => ({
            ...prev,
            organizationName: res.data.requestedOrganizationName,
          }));
        }
        if (res.data.pendingInvitations?.length > 0 && !searchParams.get('invite')) {
          setMode('invite');
        }
      })
      .catch(() => {});
  }, [user]);

  const createOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/onboarding/create-organization', orgForm);
      setSession(res.data.accessToken, res.data.refreshToken, res.data.user, res.data.csrfToken);
      navigate('/');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Unable to create organization.');
    } finally {
      setLoading(false);
    }
  };

  const acceptInvitation = async (payload: { invitationId?: string; token?: string }) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/onboarding/accept-invitation', {
        ...payload,
        department: orgForm.department,
        jobTitle: orgForm.jobTitle,
      });
      setSession(res.data.accessToken, res.data.refreshToken, res.data.user, res.data.csrfToken);
      navigate('/');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Unable to accept invitation.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0F172A] p-4">
      <div className="enterprise-card w-full max-w-lg p-7 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#243B64] text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-bold text-[#243B64] dark:text-slate-100">AUDITIQ AI</div>
              <p className="text-xs text-[#667085]">Organization Onboarding ({user?.email})</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="text-xs text-[#667085] hover:text-red-600 flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-5">
          <button
            type="button"
            onClick={() => setMode('create')}
            className={`p-2.5 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'create'
                ? 'bg-[#243B64] text-white border-[#243B64]'
                : 'border-[#E4E7EC] dark:border-slate-700'
            }`}
          >
            <Building2 className="w-4 h-4" /> Create Organization
          </button>
          <button
            type="button"
            onClick={() => setMode('invite')}
            className={`p-2.5 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'invite'
                ? 'bg-[#243B64] text-white border-[#243B64]'
                : 'border-[#E4E7EC] dark:border-slate-700'
            }`}
          >
            <Mail className="w-4 h-4" /> Join via Invitation
          </button>
        </div>

        {mode === 'create' ? (
          <form onSubmit={createOrganization} className="space-y-3.5">
            <p className="text-xs text-[#667085]">
              Create a new isolated tenant workspace. Existing organizations require an administrator invitation.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Organization Name</label>
              <input
                required
                value={orgForm.organizationName}
                onChange={(e) => setOrgForm({ ...orgForm, organizationName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Industry</label>
                <input
                  required
                  value={orgForm.industry}
                  onChange={(e) => setOrgForm({ ...orgForm, industry: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Headquarters</label>
                <input
                  required
                  value={orgForm.headquarters}
                  onChange={(e) => setOrgForm({ ...orgForm, headquarters: e.target.value })}
                  placeholder="City, Country"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Department</label>
                <input
                  value={orgForm.department}
                  onChange={(e) => setOrgForm({ ...orgForm, department: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Job Title</label>
                <input
                  value={orgForm.jobTitle}
                  onChange={(e) => setOrgForm({ ...orgForm, jobTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
                />
              </div>
            </div>
            {error && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                {error}
              </div>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? 'Provisioning Workspace...' : 'Create Organization & Continue'}
            </Button>
          </form>
        ) : (
          <div className="space-y-4">
            {pendingInvites.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold">Pending Invitations for {user?.email}</div>
                {pendingInvites.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-3 rounded border border-[var(--color-border)] flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold">{inv.organizationName}</div>
                      <div className="text-[#667085]">Assigned Role: {inv.role}</div>
                    </div>
                    <Button
                      size="sm"
                      disabled={loading}
                      onClick={() => acceptInvitation({ invitationId: inv.id })}
                    >
                      Accept
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                acceptInvitation({ token: inviteToken.trim() });
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium mb-1">Invitation Token</label>
                <input
                  required
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  placeholder="Paste invitation token from your email"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] dark:border-slate-700 rounded-md"
                />
              </div>
              {error && (
                <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {error}
                </div>
              )}
              <Button type="submit" disabled={loading} className="w-full">
                Join Organization
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
