'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Key,
  Laptop,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { ApexPageHeader } from '@/components/apex/ApexPageHeader';
import { ApexFormRegion, ApexFormField } from '@/components/apex/ApexForm';
import { useAuth } from '@/components/apex/AuthProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiFetch, apiMutate } from '@/lib/api';

interface MfaStatus {
  enabled: boolean;
  remainingRecoveryCodes: number;
}

interface EnrollmentResponse {
  secret: string;
  provisioningUri: string;
  expiresAt: string;
}

interface SessionItem {
  id: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface MfaPolicy {
  companyRequired: boolean;
  rolePolicies: Array<{ id: string; name: string; mfaRequired: boolean }>;
}

interface LicenseStatus {
  hasInstalledLicense: boolean;
  state: 'DEV_EVALUATION' | 'UNLICENSED' | 'ACTIVE' | 'GRACE_PERIOD' | 'EXPIRED' | 'INVALID_SIGNATURE';
  signatureVerified: boolean;
  writeOperationsAllowed: boolean;
  readAndExportPreserved: boolean;
  usage: { companies: number; activeUsers: number };
  entitlements: { maxCompanies: number; maxActiveUsers: number; features: string[] };
  license: {
    licenseId: string;
    customerName: string;
    edition: string;
    keyId: string;
    issuedAt: string;
    expiresAt: string;
    graceEndsAt: string;
  } | null;
}

interface LicenseHistoryRow {
  id: string;
  licenseId: string;
  customerName: string;
  edition: string;
  expiresAt: string;
  isActive: boolean;
  createdAt: string;
}

export default function SecurityPage() {
  const { session, refreshAuth } = useAuth();
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // MFA
  const [mfaStatus, setMfaStatus] = useState<MfaStatus | null>(null);
  const [enrollPassword, setEnrollPassword] = useState('');
  const [enrollment, setEnrollment] = useState<EnrollmentResponse | null>(null);
  const [confirmCode, setConfirmCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mfaManagePassword, setMfaManagePassword] = useState('');
  const [mfaManageTotp, setMfaManageTotp] = useState('');
  const [mfaManageRecovery, setMfaManageRecovery] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Active sessions
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  // Change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // MFA policy (admin)
  const [policy, setPolicy] = useState<MfaPolicy | null>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);

  // Licensing
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [licenseHistory, setLicenseHistory] = useState<LicenseHistoryRow[]>([]);
  const [licensePayload, setLicensePayload] = useState('');
  const [licenseSignature, setLicenseSignature] = useState('');
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [showLicenseForm, setShowLicenseForm] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [mfaRes, sessRes, licRes, histRes] = await Promise.all([
      apiFetch<MfaStatus>('/api/auth/mfa/status'),
      apiFetch<SessionItem[]>('/api/auth/sessions'),
      apiFetch<LicenseStatus>('/api/licensing/status'),
      apiFetch<LicenseHistoryRow[]>('/api/licensing/history'),
    ]);

    if (mfaRes.data) setMfaStatus(mfaRes.data);
    if (sessRes.data) setSessions(sessRes.data);
    if (licRes.data) setLicenseStatus(licRes.data);
    if (histRes.data) setLicenseHistory(histRes.data);

    if (session?.isAdministrator) {
      const polRes = await apiFetch<MfaPolicy>('/api/rbac/security/mfa/policy');
      if (polRes.data) {
        setPolicy(polRes.data);
        setPolicyError(null);
      } else {
        setPolicy(null);
        setPolicyError(polRes.error || 'Could not load MFA policy.');
      }
    } else {
      setPolicy(null);
      setPolicyError(null);
    }

    setLoading(false);
  }, [session?.isAdministrator]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ kind: 'ok', text: `${label} copied to clipboard.` });
    } catch {
      setNotice({ kind: 'err', text: `Could not copy ${label}. Copy it manually.` });
    }
  };

  const handleStartEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    setNotice(null);
    const res = await apiMutate<EnrollmentResponse>('/api/auth/mfa/enrollment', {
      method: 'POST',
      body: JSON.stringify({ password: enrollPassword }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || 'Could not start MFA enrollment.' });
    } else {
      setEnrollment(res.data);
      setEnrollPassword('');
      setNotice({ kind: 'ok', text: 'Enrollment initialized. Enter the 6-digit code from your authenticator app.' });
    }
    setMfaBusy(false);
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    setNotice(null);
    const res = await apiMutate<{ enabled: true; recoveryCodes: string[] }>('/api/auth/mfa/enrollment/confirm', {
      method: 'POST',
      body: JSON.stringify({ code: confirmCode.trim() }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || 'Invalid verification code.' });
    } else {
      setEnrollment(null);
      setConfirmCode('');
      setRecoveryCodes(res.data.recoveryCodes);
      setNotice({ kind: 'ok', text: 'MFA enabled. Save your one-time recovery codes now — they will not be shown again.' });
      await loadAll();
    }
    setMfaBusy(false);
  };

  const handleMfaManage = async (mode: 'regen' | 'disable') => {
    if (mfaManageTotp.trim() && mfaManageRecovery.trim()) {
      setNotice({ kind: 'err', text: 'Provide either a TOTP code or a recovery code, not both.' });
      return;
    }
    setMfaBusy(true);
    setNotice(null);
    const body: Record<string, string> = { password: mfaManagePassword };
    if (mfaManageTotp.trim()) body.totpCode = mfaManageTotp.trim();
    if (mfaManageRecovery.trim()) body.recoveryCode = mfaManageRecovery.trim();

    if (mode === 'regen') {
      const res = await apiMutate<{ recoveryCodes: string[] }>('/api/auth/mfa/recovery-codes/regenerate', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (!res.data) {
        setNotice({ kind: 'err', text: res.error || 'Failed to regenerate recovery codes.' });
      } else {
        setRecoveryCodes(res.data.recoveryCodes);
        setMfaManagePassword('');
        setMfaManageTotp('');
        setMfaManageRecovery('');
        setNotice({ kind: 'ok', text: 'Recovery codes regenerated. Store the new codes safely.' });
        await loadAll();
      }
    } else {
      const res = await apiMutate<{ disabled: true }>('/api/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (!res.data) {
        setNotice({ kind: 'err', text: res.error || 'Failed to disable MFA.' });
      } else {
        setRecoveryCodes(null);
        setMfaManagePassword('');
        setMfaManageTotp('');
        setMfaManageRecovery('');
        setNotice({ kind: 'ok', text: 'MFA disabled for your account.' });
        await loadAll();
      }
    }
    setMfaBusy(false);
  };

  const handleRevokeSession = async (sessionId: string) => {
    setSessionsBusy(true);
    setNotice(null);
    const res = await apiMutate(`/api/auth/sessions/${sessionId}/revoke`, { method: 'POST' });
    if (res.error) setNotice({ kind: 'err', text: res.error });
    else {
      setNotice({ kind: 'ok', text: 'Session revoked.' });
      await loadAll();
    }
    setSessionsBusy(false);
  };

  const handleRevokeOthers = async () => {
    setSessionsBusy(true);
    setNotice(null);
    const res = await apiMutate<{ revokedCount: number }>('/api/auth/sessions/revoke-others', { method: 'POST' });
    if (!res.data) setNotice({ kind: 'err', text: res.error || 'Could not revoke other sessions.' });
    else {
      setNotice({ kind: 'ok', text: `Revoked ${res.data.revokedCount} other active session(s).` });
      await loadAll();
    }
    setSessionsBusy(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (newPassword !== confirmNewPassword) {
      setNotice({ kind: 'err', text: 'New password confirmation does not match.' });
      return;
    }
    setPwBusy(true);
    const res = await apiMutate<{ changed: true }>('/api/accounts/me/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || 'Password change failed.' });
      setPwBusy(false);
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setPwBusy(false);
    await refreshAuth();
  };

  const handleToggleCompanyMfa = async (required: boolean) => {
    setPolicyBusy(true);
    setNotice(null);
    const res = await apiMutate<{ mfaRequired: boolean }>('/api/rbac/security/mfa/company-policy', {
      method: 'PATCH',
      body: JSON.stringify({ required }),
    });
    if (res.error) setNotice({ kind: 'err', text: res.error });
    else {
      setNotice({ kind: 'ok', text: `Company-wide MFA policy ${required ? 'enabled' : 'disabled'}.` });
      await loadAll();
    }
    setPolicyBusy(false);
  };

  const handleToggleRoleMfa = async (roleId: string, required: boolean) => {
    setPolicyBusy(true);
    setNotice(null);
    const res = await apiMutate<{ roleId: string; mfaRequired: boolean }>(
      `/api/rbac/security/mfa/roles/${roleId}`,
      { method: 'PATCH', body: JSON.stringify({ required }) },
    );
    if (res.error) setNotice({ kind: 'err', text: res.error });
    else {
      setNotice({ kind: 'ok', text: `Role MFA policy ${required ? 'enabled' : 'disabled'}.` });
      await loadAll();
    }
    setPolicyBusy(false);
  };

  const handleInstallLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setLicenseBusy(true);
    setNotice(null);
    const res = await apiMutate<LicenseStatus>('/api/licensing/license', {
      method: 'PUT',
      body: JSON.stringify({ payload: licensePayload.trim(), signature: licenseSignature.trim() }),
    });
    if (!res.data) {
      setNotice({ kind: 'err', text: res.error || 'License installation failed.' });
    } else {
      setLicensePayload('');
      setLicenseSignature('');
      setShowLicenseForm(false);
      setNotice({ kind: 'ok', text: 'Signed license envelope installed and verified.' });
      await loadAll();
    }
    setLicenseBusy(false);
  };

  const licenseStateVariant = (state?: LicenseStatus['state']) => {
    if (state === 'ACTIVE') return 'success';
    if (state === 'DEV_EVALUATION') return 'info';
    if (state === 'GRACE_PERIOD') return 'warning';
    return 'destructive';
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ApexPageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Security & MFA' }]}
        title="Security, MFA Policies & Local Licensing"
        subtitle="Manage TOTP multi-factor authentication, active sessions, account password, company MFA enforcement, and Ed25519 local licenses."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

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

      {recoveryCodes && (
        <ApexFormRegion
          title="One-Time MFA Recovery Codes"
          subtitle="Save these codes in a secure password manager. They will not be displayed again."
          actions={
            <Button
              size="sm"
              variant="outline"
              className="text-xs gap-1.5"
              onClick={() => void copyText(recoveryCodes.join('\n'), 'Recovery codes')}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy All
            </Button>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs">
            {recoveryCodes.map((code) => (
              <div key={code} className="px-3 py-2 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {code}
              </div>
            ))}
          </div>
          <Button size="sm" variant="ghost" className="mt-3 text-xs" onClick={() => setRecoveryCodes(null)}>
            I have saved these codes
          </Button>
        </ApexFormRegion>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: TOTP MFA */}
        <ApexFormRegion
          title="Two-Factor Authentication (TOTP)"
          subtitle="RFC 6238 authenticator with encrypted secret storage and one-time recovery codes"
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Key className="h-4 w-4 text-emerald-600" />
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                    Authenticator Status
                  </span>
                  <span className="text-slate-500">
                    {mfaStatus?.enabled
                      ? `${mfaStatus.remainingRecoveryCodes} unused recovery code(s) remaining`
                      : 'Not yet enrolled on your account'}
                  </span>
                </div>
              </div>
              <Badge variant={mfaStatus?.enabled ? 'success' : 'outline'}>
                {mfaStatus ? (mfaStatus.enabled ? 'Enabled' : 'Not Enrolled') : 'Loading…'}
              </Badge>
            </div>

            {mfaStatus && !mfaStatus.enabled && !enrollment && (
              <form onSubmit={handleStartEnroll} className="space-y-3">
                <ApexFormField label="Confirm Current Password (min 12 chars)" required>
                  <Input
                    type="password"
                    value={enrollPassword}
                    onChange={(e) => setEnrollPassword(e.target.value)}
                    minLength={12}
                    required
                    autoComplete="current-password"
                    className="h-9 text-xs"
                  />
                </ApexFormField>
                <Button type="submit" size="sm" disabled={mfaBusy} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                  {mfaBusy ? 'Starting…' : 'Start MFA Enrollment'}
                </Button>
              </form>
            )}

            {enrollment && (
              <form onSubmit={handleConfirmEnroll} className="space-y-3 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20">
                <div className="space-y-1">
                  <span className="font-semibold block">Step 1: Add secret to your authenticator app</span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] break-all">
                      {enrollment.secret}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => void copyText(enrollment.secret, 'TOTP secret')}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-500 break-all">URI: {enrollment.provisioningUri}</p>
                </div>
                <ApexFormField label="Step 2: Enter 6-digit verification code" required>
                  <Input
                    inputMode="numeric"
                    maxLength={6}
                    value={confirmCode}
                    onChange={(e) => setConfirmCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                    placeholder="123456"
                    className="h-9 text-sm font-mono tracking-widest"
                  />
                </ApexFormField>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={mfaBusy} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">
                    {mfaBusy ? 'Verifying…' : 'Confirm & Enable MFA'}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEnrollment(null)} className="text-xs">
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            {mfaStatus?.enabled && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-slate-500">
                  Enter your current password and either a 6-digit TOTP code or a recovery code to rotate recovery codes or disable MFA.
                </p>
                <Input
                  type="password"
                  placeholder="Current password"
                  value={mfaManagePassword}
                  onChange={(e) => setMfaManagePassword(e.target.value)}
                  className="h-9 text-xs"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit TOTP code"
                    value={mfaManageTotp}
                    onChange={(e) => {
                      setMfaManageTotp(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (e.target.value) setMfaManageRecovery('');
                    }}
                    className="h-9 text-xs font-mono"
                  />
                  <Input
                    placeholder="Or recovery code"
                    value={mfaManageRecovery}
                    onChange={(e) => {
                      setMfaManageRecovery(e.target.value);
                      if (e.target.value) setMfaManageTotp('');
                    }}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={mfaBusy || !mfaManagePassword || (!mfaManageTotp && !mfaManageRecovery)}
                    onClick={() => void handleMfaManage('regen')}
                    className="text-xs"
                  >
                    Regenerate Recovery Codes
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={mfaBusy || !mfaManagePassword || (!mfaManageTotp && !mfaManageRecovery)}
                    onClick={() => void handleMfaManage('disable')}
                    className="text-xs"
                  >
                    Disable MFA
                  </Button>
                </div>
              </div>
            )}
          </div>
        </ApexFormRegion>

        {/* Card 2: Local Ed25519 Licensing */}
        <ApexFormRegion
          title="Local Offline Licensing & Entitlements"
          subtitle="Ed25519 cryptographically signed license verification with zero cloud telemetry"
        >
          {!licenseStatus ? (
            <p className="text-xs text-slate-500">Loading licensing status…</p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">State</span>
                <Badge variant={licenseStateVariant(licenseStatus.state)}>{licenseStatus.state}</Badge>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Edition</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {licenseStatus.license?.edition || 'Evaluation (Unlicensed)'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Signature Verified</span>
                <span className="font-medium">
                  {licenseStatus.signatureVerified ? 'Verified (Ed25519)' : 'Not verified'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Companies Quota</span>
                <span className="font-mono">
                  {licenseStatus.usage.companies} / {licenseStatus.entitlements.maxCompanies}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Active Users Quota</span>
                <span className="font-mono">
                  {licenseStatus.usage.activeUsers} / {licenseStatus.entitlements.maxActiveUsers}
                </span>
              </div>
              {licenseStatus.license && (
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Expiration</span>
                  <span className="font-mono">{licenseStatus.license.expiresAt.slice(0, 10)}</span>
                </div>
              )}

              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowLicenseForm((v) => !v)}
                  className="text-xs gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {showLicenseForm ? 'Hide Envelope Form' : 'Install Signed License'}
                </Button>
              </div>

              {showLicenseForm && (
                <form onSubmit={handleInstallLicense} className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <ApexFormField label="Signed JSON Payload" required>
                    <textarea
                      value={licensePayload}
                      onChange={(e) => setLicensePayload(e.target.value)}
                      rows={4}
                      required
                      placeholder='{"licenseId":"...","installationId":"...",...}'
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-background p-2 font-mono text-[11px]"
                    />
                  </ApexFormField>
                  <ApexFormField label="Ed25519 Signature (Base64 / Base64URL)" required>
                    <Input
                      value={licenseSignature}
                      onChange={(e) => setLicenseSignature(e.target.value)}
                      required
                      className="h-9 font-mono text-xs"
                    />
                  </ApexFormField>
                  <Button type="submit" size="sm" disabled={licenseBusy} className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
                    {licenseBusy ? 'Verifying & Installing…' : 'Verify & Install License'}
                  </Button>
                </form>
              )}

              {licenseHistory.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <span className="font-semibold text-slate-700 dark:text-slate-300 block">License History</span>
                  {licenseHistory.map((row) => (
                    <div key={row.id} className="flex items-center justify-between py-1 text-[11px]">
                      <span className="font-mono">{row.edition} · {row.licenseId}</span>
                      <Badge variant={row.isActive ? 'success' : 'secondary'}>
                        {row.isActive ? 'Active' : 'Archived'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </ApexFormRegion>

        {/* Card 3: Active Sessions */}
        <ApexFormRegion
          title="Active Sessions"
          subtitle="Sessions issued for your account in the active company"
          actions={
            sessions.length > 1 ? (
              <Button
                variant="outline"
                size="sm"
                disabled={sessionsBusy}
                onClick={() => void handleRevokeOthers()}
                className="text-xs text-rose-600 hover:bg-rose-50"
              >
                Revoke Others
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-2 text-xs">
            {sessions.length === 0 ? (
              <p className="text-slate-500">No active sessions returned.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Laptop className="h-4 w-4 text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium truncate">{s.id.slice(0, 12)}…</span>
                        {s.isCurrent && <Badge variant="success">Current</Badge>}
                      </div>
                      <span className="text-[11px] text-slate-500 block">
                        Started {new Date(s.createdAt).toLocaleString()} · Expires {new Date(s.expiresAt).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={sessionsBusy}
                      onClick={() => void handleRevokeSession(s.id)}
                      className="text-rose-600 hover:bg-rose-50 h-8 px-2"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </ApexFormRegion>

        {/* Card 4: Change Password */}
        <ApexFormRegion
          title="Change Account Password"
          subtitle="Updates your scrypt password hash and revokes all active sessions (you will sign in again)"
        >
          <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
            <ApexFormField label="Current Password" required>
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="h-9 text-xs"
              />
            </ApexFormField>
            <ApexFormField label="New Password (12+ chars, upper/lower/digit)" required>
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={12}
                autoComplete="new-password"
                className="h-9 text-xs"
              />
            </ApexFormField>
            <ApexFormField label="Confirm New Password" required>
              <Input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
                minLength={12}
                autoComplete="new-password"
                className="h-9 text-xs"
              />
            </ApexFormField>
            <Button type="submit" size="sm" disabled={pwBusy} className="gap-1.5 text-xs">
              <Lock className="h-3.5 w-3.5" />
              {pwBusy ? 'Updating…' : 'Change Password'}
            </Button>
          </form>
        </ApexFormRegion>
      </div>

      {/* Card 5: Company & Role MFA Policy (Administrators) */}
      {session?.isAdministrator && (
        <ApexFormRegion
          title="Company & Role MFA Enforcement Policy"
          subtitle="Administrators can require MFA across the company or per role once affected members are enrolled."
        >
          {policyError ? (
            <p className="text-xs text-rose-700 dark:text-rose-300">{policyError}</p>
          ) : !policy ? (
            <p className="text-xs text-slate-500">Loading MFA policy…</p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <div>
                    <span className="font-semibold block">Company-Wide Mandatory MFA</span>
                    <span className="text-slate-500">All active members must enroll before enabling this requirement.</span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={policy.companyRequired ? 'default' : 'outline'}
                  disabled={policyBusy}
                  onClick={() => void handleToggleCompanyMfa(!policy.companyRequired)}
                  className={policy.companyRequired ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs' : 'text-xs'}
                >
                  {policy.companyRequired ? 'Required' : 'Optional'}
                </Button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-lg border-slate-200 dark:border-slate-800">
                {policy.rolePolicies.map((rp) => (
                  <div key={rp.id} className="flex items-center justify-between px-3 py-2.5">
                    <span className="font-medium">{rp.name}</span>
                    <Button
                      size="sm"
                      variant={rp.mfaRequired ? 'default' : 'outline'}
                      disabled={policyBusy}
                      onClick={() => void handleToggleRoleMfa(rp.id, !rp.mfaRequired)}
                      className={rp.mfaRequired ? 'h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white' : 'h-7 text-[11px]'}
                    >
                      {rp.mfaRequired ? 'MFA Required' : 'MFA Optional'}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ApexFormRegion>
      )}
    </div>
  );
}
