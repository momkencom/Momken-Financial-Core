'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { apiMutate } from '@/lib/api';
import { Language } from '@/lib/i18n';
import { useAuth } from './AuthProvider';

type AuthTab = 'login' | 'activate' | 'reset';

interface AuthGateProps {
  children: React.ReactNode;
  lang: Language;
  onToggleLanguage: (next: Language) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function AuthGate({
  children,
  lang,
  onToggleLanguage,
  isDark,
  onToggleTheme,
}: AuthGateProps) {
  const { loading, bootstrap, session, authError, refreshAuth, completeAuthTransition } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 p-6">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
            M
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Momken Financial Core
            </p>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Checking workspace session…
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (session) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between h-14 px-6 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-xs shadow-xs">
            M
          </div>
          <span className="font-bold text-sm tracking-tight">
            {lang === 'ar' ? 'ممكن المالي الأساسي' : 'Momken Financial Core'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => onToggleLanguage('en')}
              className={`px-2 py-1 rounded-md transition-colors ${
                lang === 'en'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onToggleLanguage('ar')}
              className={`px-2 py-1 rounded-md transition-colors ${
                lang === 'ar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              العربية
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            title="Toggle theme"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        {!bootstrap ? (
          <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white dark:border-rose-900 dark:bg-slate-900 p-6 shadow-sm space-y-4">
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                API Connection Unavailable
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authError || 'Could not reach the backend service. Ensure the API server is running.'}
              </p>
            </div>
            <Button onClick={() => void refreshAuth()} size="sm" className="gap-2">
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </Button>
          </div>
        ) : !bootstrap.initialized ? (
          <BootstrapSetupCard
            requiresBootstrapToken={bootstrap.requiresBootstrapToken}
            lang={lang}
            onInitialized={completeAuthTransition}
          />
        ) : (
          <SignInCard
            bootstrap={bootstrap}
            authError={authError}
            lang={lang}
            onAuthenticated={completeAuthTransition}
          />
        )}
      </main>
    </div>
  );
}

function BootstrapSetupCard({
  requiresBootstrapToken,
  lang,
  onInitialized,
}: {
  requiresBootstrapToken: boolean;
  lang: Language;
  onInitialized: () => Promise<void>;
}) {
  const [installationName, setInstallationName] = useState('Momken Enterprise');
  const [companyCode, setCompanyCode] = useState('HQ');
  const [companyName, setCompanyName] = useState('Momken Headquarters');
  const [legalEntityCode, setLegalEntityCode] = useState('LE-01');
  const [legalEntityName, setLegalEntityName] = useState('Momken Financial LLC');
  const [branchCode, setBranchCode] = useState('MAIN');
  const [branchName, setBranchName] = useState('Main Branch');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNote(null);

    if (password.length < 14) {
      setError('Administrator password must be at least 14 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }
    if (requiresBootstrapToken && bootstrapToken.trim().length < 32) {
      setError('A valid bootstrap token (32+ characters) is required for this environment.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, string> = {
        installationName: installationName.trim(),
        companyCode: companyCode.trim().toUpperCase(),
        companyName: companyName.trim(),
        legalEntityCode: legalEntityCode.trim().toUpperCase(),
        legalEntityName: legalEntityName.trim(),
        branchCode: branchCode.trim().toUpperCase(),
        branchName: branchName.trim(),
        username: username.trim(),
        password,
      };
      if (requiresBootstrapToken && bootstrapToken.trim()) {
        payload.bootstrapToken = bootstrapToken.trim();
      }

      const initRes = await apiMutate<{
        installationId: string;
        companyId: string;
        administratorUserId: string;
      }>('/api/bootstrap/initialize', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!initRes.data) {
        setError(initRes.error || 'Initialization failed.');
        return;
      }

      const loginRes = await apiMutate('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          installationId: initRes.data.installationId,
          companyId: initRes.data.companyId,
          username: username.trim(),
          password,
        }),
      });

      if (loginRes.error) {
        setSuccessNote('Installation initialized. Please sign in with your administrator account.');
        await onInitialized();
        return;
      }

      await onInitialized();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="info">First-Run Setup</Badge>
          {requiresBootstrapToken && <Badge variant="warning">Bootstrap Token Required</Badge>}
        </div>
        <h1 className="text-xl font-bold tracking-tight mt-2">
          {lang === 'ar' ? 'تهيئة التثبيت الأولي' : 'Initialize Momken Financial Core'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Configure the installation root, initial company, legal entity, operating branch, and administrator account. This action permanently locks after first run.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
            {error}
          </div>
        )}
        {successNote && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            {successNote}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="boot-inst-name" className="text-xs font-semibold">Installation Name</Label>
          <Input
            id="boot-inst-name"
            value={installationName}
            onChange={(e) => setInstallationName(e.target.value)}
            required
            maxLength={160}
            className="h-9 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="boot-company-code" className="text-xs font-semibold">Company Code</Label>
            <Input
              id="boot-company-code"
              value={companyCode}
              onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
              required
              maxLength={40}
              className="h-9 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="boot-company-name" className="text-xs font-semibold">Company Name</Label>
            <Input
              id="boot-company-name"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              required
              maxLength={200}
              className="h-9 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="boot-le-code" className="text-xs font-semibold">Legal Entity Code</Label>
            <Input
              id="boot-le-code"
              value={legalEntityCode}
              onChange={(e) => setLegalEntityCode(e.target.value.toUpperCase())}
              required
              maxLength={40}
              className="h-9 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="boot-le-name" className="text-xs font-semibold">Legal Entity Name</Label>
            <Input
              id="boot-le-name"
              value={legalEntityName}
              onChange={(e) => setLegalEntityName(e.target.value)}
              required
              maxLength={200}
              className="h-9 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="boot-branch-code" className="text-xs font-semibold">Branch Code</Label>
            <Input
              id="boot-branch-code"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
              required
              maxLength={40}
              className="h-9 text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="boot-branch-name" className="text-xs font-semibold">Branch Name</Label>
            <Input
              id="boot-branch-name"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              required
              maxLength={200}
              className="h-9 text-sm"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="boot-username" className="text-xs font-semibold">Administrator Username</Label>
            <Input
              id="boot-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={120}
              autoComplete="username"
              className="h-9 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="boot-password" className="text-xs font-semibold">Password (min 14 chars)</Label>
              <Input
                id="boot-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={14}
                maxLength={256}
                autoComplete="new-password"
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="boot-password-confirm" className="text-xs font-semibold">Confirm Password</Label>
              <Input
                id="boot-password-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={14}
                maxLength={256}
                autoComplete="new-password"
                className="h-9 text-sm"
              />
            </div>
          </div>

          {requiresBootstrapToken && (
            <div className="space-y-1.5">
              <Label htmlFor="boot-token" className="text-xs font-semibold">Bootstrap Token</Label>
              <Input
                id="boot-token"
                type="password"
                value={bootstrapToken}
                onChange={(e) => setBootstrapToken(e.target.value)}
                required
                maxLength={256}
                placeholder="Paste MFC_BOOTSTRAP_TOKEN value"
                className="h-9 text-sm font-mono"
              />
            </div>
          )}
        </div>

        <Button
          type="submit"
          disabled={submitting}
          className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-2"
        >
          <ShieldCheck className="h-4 w-4" />
          {submitting ? 'Initializing installation…' : 'Initialize & Enter Workspace'}
        </Button>
      </form>
    </div>
  );
}

function SignInCard({
  bootstrap,
  authError,
  lang,
  onAuthenticated,
}: {
  bootstrap: NonNullable<ReturnType<typeof useAuth>['bootstrap']>;
  authError: string | null;
  lang: Language;
  onAuthenticated: () => Promise<void>;
}) {
  const companies = bootstrap.companies ?? [];
  const [tab, setTab] = useState<AuthTab>('login');
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showMfa, setShowMfa] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');

  // Activate / reset token states
  const [accountToken, setAccountToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(authError);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId && companies[0]?.id) {
      setCompanyId(companies[0].id);
    }
  }, [companies, companyId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!bootstrap.installation?.id || !companyId) {
      setError('Select an active company to sign in.');
      return;
    }
    if (totpCode.trim() && recoveryCode.trim()) {
      setError('Provide either a 6-digit authenticator code or a recovery code, not both.');
      return;
    }

    setSubmitting(true);
    try {
      const body: Record<string, string> = {
        installationId: bootstrap.installation.id,
        companyId,
        username: username.trim(),
        password,
      };
      if (totpCode.trim()) body.totpCode = totpCode.trim();
      if (recoveryCode.trim()) body.recoveryCode = recoveryCode.trim();

      const res = await apiMutate('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (!res.data) {
        setError(res.error || 'Invalid credentials.');
        return;
      }

      setPassword('');
      setTotpCode('');
      setRecoveryCode('');
      await onAuthenticated();
    } finally {
      setSubmitting(false);
    }
  };

  const handleTokenSubmit = async (e: React.FormEvent, mode: 'activate' | 'reset') => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'activate' ? '/api/auth/activate' : '/api/auth/reset-password';
      const res = await apiMutate(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          token: accountToken.trim(),
          password: newPassword,
        }),
      });
      if (!res.data) {
        setError(res.error || 'Token could not be verified.');
        return;
      }
      setAccountToken('');
      setNewPassword('');
      setConfirmNewPassword('');
      setTab('login');
      setNotice(
        mode === 'activate'
          ? 'Account activated. You can now sign in with your new password.'
          : 'Password reset completed. Sign in with your new password.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Building2 className="h-3.5 w-3.5 text-emerald-600" />
          <span className="font-medium truncate">
            {bootstrap.installation?.name || 'Enterprise Installation'}
          </span>
        </div>
        <h1 className="text-xl font-bold tracking-tight mt-1.5">
          {tab === 'login'
            ? lang === 'ar'
              ? 'تسجيل الدخول إلى مساحة العمل'
              : 'Sign in to workspace'
            : tab === 'activate'
            ? lang === 'ar'
              ? 'تفعيل الحساب المدعو'
              : 'Activate invited account'
            : lang === 'ar'
            ? 'إعادة تعيين كلمة المرور'
            : 'Complete password reset'}
        </h1>
        <div className="flex gap-1 mt-4 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => { setTab('login'); setError(null); }}
            className={`flex-1 py-1.5 rounded-md font-medium transition-colors ${
              tab === 'login' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            {lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => { setTab('activate'); setError(null); setNotice(null); }}
            className={`flex-1 py-1.5 rounded-md font-medium transition-colors ${
              tab === 'activate' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            {lang === 'ar' ? 'تفعيل' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => { setTab('reset'); setError(null); setNotice(null); }}
            className={`flex-1 py-1.5 rounded-md font-medium transition-colors ${
              tab === 'reset' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            {lang === 'ar' ? 'إعادة تعيين' : 'Reset'}
          </button>
        </div>
      </div>

      <div className="p-6 space-y-4">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

        {tab === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-company" className="text-xs font-semibold">
                {lang === 'ar' ? 'الشركة' : 'Company'}
              </Label>
              <select
                id="login-company"
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                required
                className="w-full h-9 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-username" className="text-xs font-semibold">
                {lang === 'ar' ? 'اسم المستخدم' : 'Username'}
              </Label>
              <Input
                id="login-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
                placeholder="admin"
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password" className="text-xs font-semibold">
                {lang === 'ar' ? 'كلمة المرور' : 'Password'}
              </Label>
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="h-9 text-sm"
              />
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowMfa((v) => !v)}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1.5"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {showMfa
                  ? lang === 'ar'
                    ? 'إخفاء رمز المصادقة / الاسترداد'
                    : 'Hide MFA / recovery code'
                  : lang === 'ar'
                  ? 'استخدام تطبيق المصادقة أو رمز الاسترداد'
                  : 'Use authenticator or recovery code'}
              </button>
              {showMfa && (
                <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="login-totp" className="text-xs">
                      {lang === 'ar' ? 'رمز المصادقة المكوّن من 6 أرقام' : '6-digit Authenticator Code'}
                    </Label>
                    <Input
                      id="login-totp"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => {
                        setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (e.target.value) setRecoveryCode('');
                      }}
                      className="h-9 text-sm font-mono tracking-widest"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="login-recovery" className="text-xs">
                      {lang === 'ar' ? 'أو رمز الاسترداد لمرة واحدة' : 'Or One-Time Recovery Code'}
                    </Label>
                    <Input
                      id="login-recovery"
                      placeholder="xxxxxxxx-xxxxxxxx-xxxxxxxx-xxxxxxxx"
                      value={recoveryCode}
                      onChange={(e) => {
                        setRecoveryCode(e.target.value);
                        if (e.target.value) setTotpCode('');
                      }}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-2"
            >
              <Lock className="h-3.5 w-3.5" />
              {submitting
                ? lang === 'ar'
                  ? 'جارٍ تسجيل الدخول…'
                  : 'Signing in…'
                : lang === 'ar'
                ? 'تسجيل الدخول'
                : 'Sign In'}
            </Button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleTokenSubmit(e, tab)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="account-token" className="text-xs font-semibold">
                {tab === 'activate'
                  ? lang === 'ar'
                    ? 'رمز الدعوة'
                    : 'Invitation Token'
                  : lang === 'ar'
                  ? 'رمز إعادة تعيين كلمة المرور'
                  : 'Password Reset Token'}
              </Label>
              <Input
                id="account-token"
                value={accountToken}
                onChange={(e) => setAccountToken(e.target.value)}
                required
                placeholder={
                  lang === 'ar'
                    ? 'الصق الرمز أحادي الاستخدام من المسؤول'
                    : 'Paste one-time token from administrator'
                }
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-password" className="text-xs font-semibold">
                {lang === 'ar'
                  ? 'كلمة المرور الجديدة (12 حرفًا على الأقل، أحرف كبيرة/صغيرة/أرقام)'
                  : 'New Password (12+ chars, upper/lower/digit)'}
              </Label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={12}
                maxLength={256}
                autoComplete="new-password"
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm-new-password" className="text-xs font-semibold">
                {lang === 'ar' ? 'تأكيد كلمة المرور' : 'Confirm Password'}
              </Label>
              <Input
                id="confirm-new-password"
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
                minLength={12}
                maxLength={256}
                autoComplete="new-password"
                className="h-9 text-sm"
              />
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-2"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {submitting
                ? lang === 'ar'
                  ? 'جارٍ التطبيق…'
                  : 'Applying…'
                : tab === 'activate'
                ? lang === 'ar'
                  ? 'تفعيل الحساب'
                  : 'Activate Account'
                : lang === 'ar'
                ? 'إعادة تعيين كلمة المرور'
                : 'Reset Password'}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
