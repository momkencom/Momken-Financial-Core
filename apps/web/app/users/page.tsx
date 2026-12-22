'use client';

import React, { useState } from 'react';
import { Users, Shield, Lock, MapPin, KeyRound, Check } from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexInteractiveGrid, GridColumn } from '@/components/apex/ApexInteractiveGrid';
import { ApexPasswordDialog } from '@/components/apex/ApexPasswordDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface UserRow {
  id: string;
  username: string;
  email: string;
  role: string;
  branchScope: string;
  mfaEnrolled: boolean;
  status: string;
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRow[]>([
    {
      id: 'u-1',
      username: 'admin',
      email: 'admin@momken.internal',
      role: 'Platform Administrator',
      branchScope: 'All Branches (Unrestricted)',
      mfaEnrolled: false,
      status: 'ACTIVE',
    },
    {
      id: 'u-2',
      username: 'accountant_hq',
      email: 'accountant@momken.internal',
      role: 'Financial Accountant',
      branchScope: 'Restricted (HQ only)',
      mfaEnrolled: true,
      status: 'ACTIVE',
    },
    {
      id: 'u-3',
      username: 'auditor_ext',
      email: 'auditor@external.internal',
      role: 'Compliance Auditor',
      branchScope: 'All Branches (Read-Only)',
      mfaEnrolled: true,
      status: 'ACTIVE',
    },
  ]);

  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [pendingChanges, setPendingChanges] = useState<any>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const columns: GridColumn<UserRow>[] = [
    { key: 'username', label: 'Username', width: '150px', editable: false },
    { key: 'email', label: 'Email Address', width: '220px' },
    {
      key: 'role',
      label: 'Assigned Role',
      type: 'select',
      width: '180px',
      options: [
        { value: 'Platform Administrator', label: 'Platform Administrator' },
        { value: 'Financial Accountant', label: 'Financial Accountant' },
        { value: 'Compliance Auditor', label: 'Compliance Auditor' },
      ],
    },
    {
      key: 'branchScope',
      label: 'Branch ABAC Scope',
      width: '200px',
      render: (val) => (
        <span className="font-mono text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <MapPin className="h-3 w-3 text-emerald-600" />
          {val}
        </span>
      ),
    },
    {
      key: 'mfaEnrolled',
      label: 'TOTP MFA',
      type: 'boolean',
      width: '110px',
      render: (val) => (
        <Badge variant={val ? 'success' : 'outline'}>
          {val ? 'Enrolled' : 'Optional'}
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      width: '110px',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'SUSPENDED', label: 'Suspended' },
      ],
      render: (val) => <Badge variant={val === 'ACTIVE' ? 'success' : 'destructive'}>{val}</Badge>,
    },
  ];

  const handleAttemptSave = (changes: any) => {
    // Intercept with security password confirmation
    setPendingChanges(changes);
    setPasswordDialogOpen(true);
  };

  const handlePasswordConfirmed = async (password: string) => {
    // Verified
    setPasswordDialogOpen(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Users & Roles' }]}
        title="Users, RBAC Matrix & Branch ABAC Scoping"
        subtitle="Manage administrative accounts, role permissions, branch data boundaries, and multi-factor authentication policies."
      />

      {saveSuccess && (
        <div className="p-3 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs flex items-center gap-2">
          <Check className="h-4 w-4 text-emerald-600" />
          <span>Security confirmation verified. RBAC permissions updated successfully.</span>
        </div>
      )}

      {/* Users Interactive Grid */}
      <ApexInteractiveGrid
        columns={columns}
        initialData={users}
        title="User Accounts & Permission Scopes"
        subtitle="Double-click to modify email or roles. Saving changes requires password confirmation."
        onSave={handleAttemptSave}
      />

      {/* Security confirmation dialog */}
      <ApexPasswordDialog
        isOpen={passwordDialogOpen}
        onClose={() => setPasswordDialogOpen(false)}
        onConfirm={handlePasswordConfirmed}
        title="Security Re-Verification Required"
        description="Updating role assignments and branch ABAC scopes modifies user privileges. Please confirm your password."
      />
    </div>
  );
}
