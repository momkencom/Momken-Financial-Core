'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  MapPin,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexFormRegion, ApexFormField } from '@/components/apex/ApexForm';
import { ApexPasswordDialog } from '@/components/apex/ApexPasswordDialog';
import { useAuth } from '@/components/apex/AuthProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiFetch, apiMutate } from '@/lib/api';

interface PermissionItem {
  code: string;
  description: string;
  module: string;
}

interface RoleItem {
  id: string;
  name: string;
  isSystem: boolean;
  mfaRequired: boolean;
  permissions: Array<{ permission: PermissionItem }>;
  _count: { memberships: number };
}

interface MembershipItem {
  id: string;
  userId: string;
  isActive: boolean;
  branchScopeMode: 'ALL' | 'RESTRICTED';
  branchIds: string[];
  user: {
    id: string;
    username: string;
    isActive: boolean;
    mfaEnabled: boolean;
    createdAt: string;
  };
  roleLinks: Array<{
    role: { id: string; name: string; isSystem: boolean; mfaRequired: boolean };
  }>;
}

interface BranchItem {
  id: string;
  code: string;
  name: string;
}

export default function UsersPage() {
  const { session } = useAuth();
  const [tab, setTab] = useState<'members' | 'roles'>('members');
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [members, setMembers] = useState<MembershipItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);

  // Invite form
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteRoleIds, setInviteRoleIds] = useState<string[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);

  // One-time secure handoff token display
  const [handoff, setHandoff] = useState<{ label: string; token: string; expiresInSeconds: number } | null>(null);

  // Edit membership modal/drawer state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editRoleIds, setEditRoleIds] = useState<string[]>([]);
  const [editBranchMode, setEditBranchMode] = useState<'ALL' | 'RESTRICTED'>('ALL');
  const [editBranchIds, setEditBranchIds] = useState<string[]>([]);
  const [memberSaveBusy, setMemberSaveBusy] = useState(false);

  // Role management
  const [newRoleName, setNewRoleName] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [renameRoleName, setRenameRoleName] = useState('');
  const [selectedPermCodes, setSelectedPermCodes] = useState<string[]>([]);
  const [roleBusy, setRoleBusy] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [usersRes, rolesRes, permsRes, branchesRes] = await Promise.all([
      apiFetch<MembershipItem[]>('/api/rbac/users'),
      apiFetch<RoleItem[]>('/api/rbac/roles'),
      apiFetch<PermissionItem[]>('/api/rbac/permissions'),
      apiFetch<BranchItem[]>('/api/organization/branches'),
    ]);

    const nextErrors: string[] = [];
    if (usersRes.data) setMembers(usersRes.data);
    else nextErrors.push(`Users: ${usersRes.error ?? 'unavailable'}`);

    if (rolesRes.data) setRoles(rolesRes.data);
    else nextErrors.push(`Roles: ${rolesRes.error ?? 'unavailable'}`);

    if (permsRes.data) setPermissions(permsRes.data);
    else nextErrors.push(`Permissions: ${permsRes.error ?? 'unavailable'}`);

    if (branchesRes.data) setBranches(branchesRes.data);

    setErrors(nextErrors);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const nonSystemRoles = useMemo(
    () => roles.filter((r) => !r.isSystem && !r.mfaRequired),
    [roles],
  );

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  const permissionsByModule = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const perm of permissions) {
      const list = map.get(perm.module) ?? [];
      list.push(perm);
      map.set(perm.module, list);
    }
    return Array.from(map.entries());
  }, [permissions]);

  const editingMember = useMemo(
    () => members.find((m) => m.id === editingMemberId) ?? null,
    [members, editingMemberId],
  );

  const openMemberEditor = (m: MembershipItem) => {
    setEditingMemberId(m.id);
    setEditRoleIds(m.roleLinks.map((link) => link.role.id));
    setEditBranchMode(m.branchScopeMode);
    setEditBranchIds(m.branchIds);
  };

  const openRoleEditor = (r: RoleItem) => {
    setSelectedRoleId(r.id);
    setRenameRoleName(r.name);
    setSelectedPermCodes(r.permissions.map((p) => p.permission.code));
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setNotice({ kind: 'ok', text: 'One-time token copied to clipboard.' });
    } catch {
      setNotice({ kind: 'err', text: 'Could not copy token automatically. Please select and copy it manually.' });
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteBusy(true);
    setNotice(null);
    const res = await apiMutate<{
      user: { id: string; username: string };
      membershipId: string;
      activationToken: string;
      expiresInSeconds: number;
    }>('/api/accounts/invitations', {
      method: 'POST',
      body: JSON.stringify({ username: inviteUsername.trim(), roleIds: inviteRoleIds }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || 'Could not invite user.' });
    } else {
      setInviteUsername('');
      setInviteRoleIds([]);
      setHandoff({
        label: `Activation token for ${res.data.user.username}`,
        token: res.data.activationToken,
        expiresInSeconds: res.data.expiresInSeconds,
      });
      setNotice({ kind: 'ok', text: `Invitation created for ${res.data.user.username}. Share the one-time token securely.` });
      await loadAll();
    }
    setInviteBusy(false);
  };

  const handlePasswordReset = async (membershipId: string, username: string) => {
    setNotice(null);
    const res = await apiMutate<{
      username: string;
      resetToken: string;
      expiresInSeconds: number;
    }>('/api/accounts/password-resets', {
      method: 'POST',
      body: JSON.stringify({ membershipId }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || `Could not issue password reset for ${username}.` });
    } else {
      setHandoff({
        label: `Password reset token for ${res.data.username}`,
        token: res.data.resetToken,
        expiresInSeconds: res.data.expiresInSeconds,
      });
      setNotice({ kind: 'ok', text: `One-time reset token generated for ${res.data.username}.` });
    }
  };

  const handleToggleActive = async (m: MembershipItem) => {
    setNotice(null);
    const res = await apiMutate(`/api/rbac/memberships/${m.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !m.isActive }),
    });
    if (res.error) setNotice({ kind: 'err', text: res.error });
    else {
      setNotice({ kind: 'ok', text: `${m.user.username} ${!m.isActive ? 'activated' : 'deactivated'}.` });
      await loadAll();
    }
  };

  const handleSaveMemberChanges = async () => {
    if (!editingMember) return;
    setMemberSaveBusy(true);
    setNotice(null);

    const roleRes = await apiMutate(`/api/rbac/memberships/${editingMember.id}/roles`, {
      method: 'PUT',
      body: JSON.stringify({ roleIds: editRoleIds }),
    });
    if (roleRes.error) {
      setNotice({ kind: 'err', text: `Roles: ${roleRes.error}` });
      setMemberSaveBusy(false);
      return;
    }

    const isAdminMember = editingMember.roleLinks.some((l) => l.role.isSystem);
    if (!isAdminMember) {
      const branchRes = await apiMutate(`/api/rbac/memberships/${editingMember.id}/branches`, {
        method: 'PUT',
        body: JSON.stringify({
          branchScopeMode: editBranchMode,
          branchIds: editBranchMode === 'ALL' ? [] : editBranchIds,
        }),
      });
      if (branchRes.error) {
        setNotice({ kind: 'err', text: `Branch scope: ${branchRes.error}` });
        setMemberSaveBusy(false);
        return;
      }
    }

    setNotice({ kind: 'ok', text: `Updated access settings for ${editingMember.user.username}.` });
    setEditingMemberId(null);
    await loadAll();
    setMemberSaveBusy(false);
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setRoleBusy(true);
    setNotice(null);
    const res = await apiMutate<RoleItem>('/api/rbac/roles', {
      method: 'POST',
      body: JSON.stringify({ name: newRoleName.trim() }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || 'Could not create role.' });
    } else {
      setNewRoleName('');
      setNotice({ kind: 'ok', text: `Role "${res.data.name}" created.` });
      await loadAll();
    }
    setRoleBusy(false);
  };

  const handleRenameRole = async () => {
    if (!selectedRole || !renameRoleName.trim()) return;
    setRoleBusy(true);
    setNotice(null);
    const res = await apiMutate(`/api/rbac/roles/${selectedRole.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: renameRoleName.trim() }),
    });
    if (res.error) setNotice({ kind: 'err', text: res.error });
    else {
      setNotice({ kind: 'ok', text: 'Role renamed.' });
      await loadAll();
    }
    setRoleBusy(false);
  };

  const handleDeleteRole = async (r: RoleItem) => {
    setRoleBusy(true);
    setNotice(null);
    const res = await apiMutate(`/api/rbac/roles/${r.id}`, { method: 'DELETE' });
    if (res.error) setNotice({ kind: 'err', text: res.error });
    else {
      setNotice({ kind: 'ok', text: `Deleted role "${r.name}".` });
      if (selectedRoleId === r.id) setSelectedRoleId(null);
      await loadAll();
    }
    setRoleBusy(false);
  };

  const handleConfirmPermissionsSave = async (password: string): Promise<boolean> => {
    if (!selectedRole) return true;
    const res = await apiMutate(`/api/rbac/roles/${selectedRole.id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({
        permissionCodes: selectedPermCodes,
        currentPassword: password,
      }),
    });
    if (res.error) {
      if (res.status === 401) {
        return false;
      }
      setNotice({ kind: 'err', text: res.error });
      return true;
    }
    setNotice({ kind: 'ok', text: `Permissions updated for "${selectedRole.name}".` });
    await loadAll();
    return true;
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Users & Roles' }]}
        title="Users, RBAC Matrix & Branch ABAC Scoping"
        subtitle="Live company memberships, one-time invitations, custom role definitions, permission matrices, and branch boundaries."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-4 w-4" />
            Some identity data could not be loaded
          </div>
          <ul className="mt-1 list-disc list-inside">
            {errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {notice && (
        <div
          role={notice.kind === 'err' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            notice.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {notice.kind === 'ok' ? (
            <Check className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {handoff && (
        <ApexFormRegion
          title={handoff.label}
          subtitle={`Manual secure handoff token — expires in ${Math.round(handoff.expiresInSeconds / 60)} minutes. Shown once.`}
          actions={
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="text-xs gap-1.5" onClick={() => void copyToken(handoff.token)}>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <Button size="sm" variant="ghost" className="text-xs" onClick={() => setHandoff(null)}>
                Dismiss
              </Button>
            </div>
          }
        >
          <code className="block p-3 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs break-all">
            {handoff.token}
          </code>
        </ApexFormRegion>
      )}

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl max-w-xs text-xs">
        <button
          type="button"
          onClick={() => setTab('members')}
          className={`flex-1 py-1.5 rounded-lg font-semibold transition-all ${
            tab === 'members' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          Members ({members.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('roles')}
          className={`flex-1 py-1.5 rounded-lg font-semibold transition-all ${
            tab === 'roles' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          Roles & Permissions ({roles.length})
        </button>
      </div>

      {tab === 'members' && (
        <div className="space-y-6">
          <ApexFormRegion
            title="Invite User"
            subtitle="Creates a pending user account in this company and returns a one-time activation token for secure handoff."
          >
            <form onSubmit={handleInvite} className="grid grid-cols-1 md:grid-cols-[1fr_2fr_auto] gap-4 items-end">
              <ApexFormField label="Username" required>
                <Input
                  value={inviteUsername}
                  onChange={(e) => setInviteUsername(e.target.value)}
                  required
                  minLength={3}
                  maxLength={120}
                  placeholder="accountant.hq"
                  className="h-9 text-xs"
                />
              </ApexFormField>
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                  Initial Roles (non-system)
                </span>
                {nonSystemRoles.length === 0 ? (
                  <p className="text-[11px] text-slate-500 h-9 flex items-center">
                    No custom roles yet — create one in the Roles tab or invite with no roles first.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {nonSystemRoles.map((r) => {
                      const checked = inviteRoleIds.includes(r.id);
                      return (
                        <label
                          key={r.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer ${
                            checked
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setInviteRoleIds((prev) =>
                                e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                              )
                            }
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span>{r.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              <Button type="submit" size="sm" disabled={inviteBusy} className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5">
                <UserPlus className="h-3.5 w-3.5" />
                {inviteBusy ? 'Inviting…' : 'Invite User'}
              </Button>
            </form>
          </ApexFormRegion>

          <ApexFormRegion
            title="Company Memberships"
            subtitle="Active and pending user accounts assigned to the current company"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3">Username</th>
                    <th className="py-2.5 px-3">Roles</th>
                    <th className="py-2.5 px-3">Branch Scope</th>
                    <th className="py-2.5 px-3">MFA</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {members.map((m) => {
                    const isSelf = m.userId === session?.user.id;
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-medium">
                          {m.user.username}
                          {isSelf && <Badge variant="secondary" className="ms-2">You</Badge>}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1">
                            {m.roleLinks.length === 0 ? (
                              <span className="text-slate-400">No roles</span>
                            ) : (
                              m.roleLinks.map((link) => (
                                <Badge key={link.role.id} variant={link.role.isSystem ? 'info' : 'outline'}>
                                  {link.role.name}
                                </Badge>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-emerald-600" />
                            {m.branchScopeMode === 'ALL'
                              ? 'All branches'
                              : `Restricted (${m.branchIds.length})`}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <Badge variant={m.user.mfaEnabled ? 'success' : 'outline'}>
                            {m.user.mfaEnabled ? 'Enrolled' : 'Optional'}
                          </Badge>
                        </td>
                        <td className="py-3 px-3">
                          <Badge variant={m.isActive && m.user.isActive ? 'success' : 'secondary'}>
                            {!m.user.isActive ? 'Pending Activation' : m.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!isSelf && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => openMemberEditor(m)}
                              >
                                Access
                              </Button>
                            )}
                            {m.user.isActive && m.isActive && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] gap-1"
                                onClick={() => void handlePasswordReset(m.id, m.user.username)}
                              >
                                <KeyRound className="h-3 w-3" />
                                Reset Token
                              </Button>
                            )}
                            {!isSelf && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px]"
                                onClick={() => void handleToggleActive(m)}
                              >
                                {m.isActive ? 'Deactivate' : 'Activate'}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!loading && members.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No memberships found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </ApexFormRegion>

          {editingMember && (
            <ApexFormRegion
              title={`Edit Access — ${editingMember.user.username}`}
              subtitle="Assign roles and branch-level ABAC restrictions for this membership."
              actions={
                <Button size="sm" variant="ghost" className="text-xs" onClick={() => setEditingMemberId(null)}>
                  Close
                </Button>
              }
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                <div className="space-y-2">
                  <span className="font-semibold block">Assigned Roles</span>
                  {roles.map((r) => {
                    const checked = editRoleIds.includes(r.id);
                    return (
                      <label key={r.id} className="flex items-center gap-2 py-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setEditRoleIds((prev) =>
                              e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                            )
                          }
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>{r.name}</span>
                        {r.isSystem && <Badge variant="info">System</Badge>}
                      </label>
                    );
                  })}
                </div>
                <div className="space-y-3">
                  <span className="font-semibold block">Branch ABAC Scope</span>
                  {editingMember.roleLinks.some((l) => l.role.isSystem) ? (
                    <p className="text-slate-500">Administrator memberships always retain ALL branch access.</p>
                  ) : (
                    <>
                      <div className="flex gap-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            checked={editBranchMode === 'ALL'}
                            onChange={() => setEditBranchMode('ALL')}
                          />
                          All branches
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            checked={editBranchMode === 'RESTRICTED'}
                            onChange={() => setEditBranchMode('RESTRICTED')}
                          />
                          Restricted
                        </label>
                      </div>
                      {editBranchMode === 'RESTRICTED' && (
                        <div className="space-y-1.5 pt-1">
                          {branches.map((b) => {
                            const checked = editBranchIds.includes(b.id);
                            return (
                              <label key={b.id} className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setEditBranchIds((prev) =>
                                      e.target.checked ? [...prev, b.id] : prev.filter((id) => id !== b.id),
                                    )
                                  }
                                />
                                <span className="font-mono">{b.code}</span>
                                <span>{b.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Button size="sm" variant="outline" className="text-xs" onClick={() => setEditingMemberId(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={memberSaveBusy}
                  onClick={() => void handleSaveMemberChanges()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                >
                  {memberSaveBusy ? 'Saving…' : 'Save Access Changes'}
                </Button>
              </div>
            </ApexFormRegion>
          )}
        </div>
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
          <ApexFormRegion title="Roles" subtitle="System and custom company roles">
            <form onSubmit={handleCreateRole} className="flex gap-2 mb-4">
              <Input
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="New custom role name"
                maxLength={120}
                required
                className="h-9 text-xs"
              />
              <Button type="submit" size="sm" disabled={roleBusy} className="h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </form>
            <div className="space-y-2">
              {roles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openRoleEditor(r)}
                  className={`w-full text-left p-3 rounded-lg border text-xs transition-colors ${
                    selectedRoleId === r.id
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r.name}</span>
                    {r.isSystem && <Badge variant="info">System</Badge>}
                  </div>
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    {r.permissions.length} permission(s) · {r._count.memberships} member(s)
                  </span>
                </button>
              ))}
            </div>
          </ApexFormRegion>

          <ApexFormRegion
            title={selectedRole ? `Permissions — ${selectedRole.name}` : 'Role Permission Matrix'}
            subtitle={
              selectedRole
                ? selectedRole.isSystem
                  ? 'System role permissions are immutable.'
                  : 'Saving sensitive permission changes requires administrator password re-verification.'
                : 'Select a role on the left to inspect or update its permissions.'
            }
            actions={
              selectedRole && !selectedRole.isSystem ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={roleBusy || selectedRole._count.memberships > 0}
                  onClick={() => void handleDeleteRole(selectedRole)}
                  className="text-xs text-rose-600 hover:bg-rose-50 gap-1"
                  title={
                    selectedRole._count.memberships > 0
                      ? 'Remove role from all members before deleting'
                      : 'Delete unassigned role'
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              ) : undefined
            }
          >
            {!selectedRole ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <Shield className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-700 mb-2" />
                Choose a role to configure its permissions.
              </div>
            ) : (
              <div className="space-y-5 text-xs">
                {!selectedRole.isSystem && (
                  <div className="flex flex-wrap items-end gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex-1 min-w-[200px] space-y-1">
                      <label htmlFor="rename-role" className="font-semibold block">Role Name</label>
                      <Input
                        id="rename-role"
                        value={renameRoleName}
                        onChange={(e) => setRenameRoleName(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    <Button size="sm" variant="outline" disabled={roleBusy} onClick={() => void handleRenameRole()} className="h-9 text-xs">
                      Rename Role
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {permissionsByModule.map(([mod, list]) => (
                    <div key={mod} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                      <span className="font-semibold uppercase tracking-wide text-[11px] text-slate-500 block">
                        {mod}
                      </span>
                      {list.map((perm) => {
                        const checked = selectedPermCodes.includes(perm.code);
                        return (
                          <label key={perm.code} className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={selectedRole.isSystem}
                              checked={checked}
                              onChange={(e) =>
                                setSelectedPermCodes((prev) =>
                                  e.target.checked
                                    ? [...prev, perm.code]
                                    : prev.filter((c) => c !== perm.code),
                                )
                              }
                              className="mt-0.5 rounded border-slate-300 text-emerald-600"
                            />
                            <div>
                              <span className="font-mono font-medium block">{perm.code}</span>
                              <span className="text-[11px] text-slate-500">{perm.description}</span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {!selectedRole.isSystem && (
                  <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      size="sm"
                      disabled={roleBusy}
                      onClick={() => setPasswordDialogOpen(true)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                    >
                      Save Permissions ({selectedPermCodes.length})
                    </Button>
                  </div>
                )}
              </div>
            )}
          </ApexFormRegion>
        </div>
      )}

      <ApexPasswordDialog
        isOpen={passwordDialogOpen}
        onClose={() => setPasswordDialogOpen(false)}
        onConfirm={handleConfirmPermissionsSave}
        title="Security Re-Verification Required"
        description="Confirm your current administrator password before applying permission matrix changes."
      />
    </div>
  );
}
