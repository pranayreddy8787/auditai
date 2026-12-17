import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Plus } from 'lucide-react';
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

const ROLES = [
  'Super Admin',
  'Chief Audit Executive',
  'Audit Manager',
  'Auditor',
  'Compliance Manager',
  'Control Owner',
];

export const UsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user: currentUser, hasPermission } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('Auditor');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'Auditor',
    department: 'Internal Audit',
    jobTitle: 'IT Auditor',
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/users')).data,
  });

  const createUser = useMutation({
    mutationFn: async () => (await api.post('/users', form)).data,
    onSuccess: () => {
      setModalOpen(false);
      setForm({ ...form, name: '', email: '', password: '' });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const sendInvite = useMutation({
    mutationFn: async () =>
      (await api.post('/users/invite', { email: inviteEmail, role: inviteRole })).data,
    onSuccess: () => {
      setInviteOpen(false);
      setInviteEmail('');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const updateRole = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: string }) =>
      (await api.patch(`/users/${id}`, { role })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorState message="Failed to load users." onRetry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        title="User & Role Management"
        subtitle="Manage enterprise users, send organization invitations, and assign backend-enforced RBAC roles."
        actions={
          hasPermission('users:manage') && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setInviteOpen(true)}>
                <Mail className="w-4 h-4" /> Send Invitation
              </Button>
              <Button size="sm" onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" /> Add User
              </Button>
            </>
          )
        }
      />

      <DataTable
        rows={data.users}
        columns={[
          {
            key: 'name',
            header: 'Name',
            sortValue: (r: any) => r.name,
            render: (r: any) => <span className="font-medium">{r.name}</span>,
          },
          { key: 'email', header: 'Email', render: (r: any) => r.email },
          { key: 'dept', header: 'Department', render: (r: any) => r.department },
          {
            key: 'role',
            header: 'Role',
            render: (r: any) =>
              hasPermission('users:manage') && String(r._id) !== String(currentUser?.id) ? (
                <select
                  value={r.role}
                  onChange={(e) => updateRole.mutate({ id: r._id, role: e.target.value })}
                  className="px-2 py-1 text-xs rounded"
                >
                  {ROLES.map((rl) => (
                    <option key={rl} value={rl}>
                      {rl}
                    </option>
                  ))}
                </select>
              ) : (
                r.role
              ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (r: any) => (
              <StatusBadge value={r.status === 'Active' ? 'Effective' : 'Ineffective'} />
            ),
          },
        ]}
      />

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite User to Organization">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendInvite.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Work Email</label>
            <input
              required
              type="email"
              placeholder="colleague@company.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Assigned Role</label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
            >
              {ROLES.map((rl) => (
                <option key={rl} value={rl}>
                  {rl}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={sendInvite.isPending}>
              Send Invitation
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Organization User">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createUser.mutate();
          }}
          className="space-y-3"
        >
          <input
            required
            placeholder="Full Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <input
            required
            type="email"
            placeholder="Work Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <input
            required
            type="password"
            minLength={8}
            placeholder="Temporary Password (min 8 chars)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-[var(--color-border)] rounded-md"
          >
            {ROLES.map((rl) => (
              <option key={rl} value={rl}>
                {rl}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create User</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
