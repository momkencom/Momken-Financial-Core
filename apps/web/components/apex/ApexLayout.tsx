'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  Building2,
  Users,
  ShieldCheck,
  History,
  Grid3X3,
  ExternalLink,
  LogOut,
  Menu,
  X,
  Moon,
  Sun,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApexSessionWarning } from './ApexSessionWarning';
import { AuthProvider, useAuth } from './AuthProvider';
import { AuthGate } from './AuthGate';
import { I18nProvider } from './I18nProvider';
import { translations, Language } from '@/lib/i18n';

export interface ApexLayoutProps {
  children: React.ReactNode;
}

export function ApexLayout({ children }: ApexLayoutProps) {
  const [lang, setLang] = useState<Language>('en');
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const savedLang = (localStorage.getItem('mfc_lang') as Language) || 'en';
    setLang(savedLang);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = savedLang;
      document.documentElement.dir = savedLang === 'ar' ? 'rtl' : 'ltr';
    }

    const savedTheme = localStorage.getItem('mfc_theme');
    if (savedTheme === 'dark') {
      setIsDark(true);
      if (typeof document !== 'undefined') {
        document.documentElement.classList.add('dark');
      }
    }
  }, []);

  const toggleLanguage = (newLang: Language) => {
    setLang(newLang);
    localStorage.setItem('mfc_lang', newLang);
    document.documentElement.lang = newLang;
    document.documentElement.dir = newLang === 'ar' ? 'rtl' : 'ltr';
  };

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('mfc_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('mfc_theme', 'light');
      }
      return next;
    });
  };

  return (
    <I18nProvider lang={lang} onChangeLang={toggleLanguage}>
      <AuthProvider>
        <AuthGate
          lang={lang}
          onToggleLanguage={toggleLanguage}
          isDark={isDark}
          onToggleTheme={toggleTheme}
        >
          <WorkspaceShell
            lang={lang}
            onToggleLanguage={toggleLanguage}
            isDark={isDark}
            onToggleTheme={toggleTheme}
          >
            {children}
          </WorkspaceShell>
        </AuthGate>
      </AuthProvider>
    </I18nProvider>
  );
}

function WorkspaceShell({
  children,
  lang,
  onToggleLanguage,
  isDark,
  onToggleTheme,
}: {
  children: React.ReactNode;
  lang: Language;
  onToggleLanguage: (next: Language) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}) {
  const pathname = usePathname();
  const { session, companyVersion, switchCompany, logout } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switchingCompany, setSwitchingCompany] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuCloseRef = useRef<HTMLButtonElement>(null);
  const mobileMenuDialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    mobileMenuCloseRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        return;
      }
      if (event.key === 'Tab') {
        const focusable = mobileMenuDialogRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled])',
        );
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      mobileMenuButtonRef.current?.focus();
    };
  }, [mobileMenuOpen]);

  const t = translations[lang];

  const navigation = [
    { label: t.overview, href: '/', icon: LayoutDashboard },
    { label: t.accountingLedger, href: '/ledger', icon: BookOpen },
    { label: t.interactiveGridDemo, href: '/interactive-grid', icon: Grid3X3 },
    { label: t.organization, href: '/organization', icon: Building2 },
    { label: t.usersRoles, href: '/users', icon: Users },
    { label: t.securityMfa, href: '/security', icon: ShieldCheck },
    { label: t.auditLog, href: '/audit', icon: History },
  ];

  const username = session?.user.username ?? 'user';
  const initials = username
    .replace(/[^A-Za-z0-9]/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'U';
  const roleLabel = session?.roles.map((r) => r.name).join(', ') || 'Member';
  const companies = session?.companies ?? [];

  const handleCompanyChange = async (nextCompanyId: string) => {
    if (!nextCompanyId || nextCompanyId === session?.companyId) return;
    setSwitchingCompany(true);
    setSwitchError(null);
    const res = await switchCompany(nextCompanyId);
    if (!res.ok) {
      setSwitchError(res.error || 'Could not switch company.');
    }
    setSwitchingCompany(false);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-e border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-300 z-30 select-none ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="flex items-center justify-between h-14 px-4 border-b border-slate-100 dark:border-slate-800/80">
          {!sidebarCollapsed ? (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-xs shadow-xs">
                M
              </div>
              <span className="font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {t.appName}
              </span>
            </div>
          ) : (
            <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-xs shadow-xs">
              M
            </div>
          )}
          <button
            type="button"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className={`text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 ${
              sidebarCollapsed ? 'hidden' : 'block'
            }`}
          >
            {lang === 'ar' ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-emerald-600 dark:text-emerald-400' : ''
                  }`}
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/80">
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              title={sidebarCollapsed ? t.apiReference : undefined}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors ${
                sidebarCollapsed ? 'justify-center px-2' : ''
              }`}
            >
              <ExternalLink className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{t.apiReference}</span>}
            </a>
          </div>
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800/80">
          <div className={`flex items-center gap-2.5 ${sidebarCollapsed ? 'justify-center' : ''}`}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-bold text-xs">
              {initials}
            </div>
            {!sidebarCollapsed && (
              <div className="flex-1 overflow-hidden">
                <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {username}
                </span>
                <span className="block text-[11px] text-slate-400 truncate" title={roleLabel}>
                  {roleLabel}
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Workspace Body */}
      <div className="flex flex-col flex-1 h-screen overflow-hidden">
        <ApexSessionWarning />

        {switchError && (
          <div
            role="alert"
            className="px-4 py-2 text-xs bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200 border-b border-rose-200 dark:border-rose-900 flex items-center justify-between"
          >
            <span>{switchError}</span>
            <button type="button" onClick={() => setSwitchError(null)} className="text-rose-600 hover:text-rose-900">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <header className="flex items-center justify-between h-14 px-4 sm:px-6 border-b border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 select-none z-20 shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation-dialog"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden rounded-md p-1 text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-slate-400"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                {session?.installation.name || t.appName}
              </span>
              <span>/</span>
              {companies.length > 0 ? (
                <label className="flex items-center gap-1.5 min-w-0">
                  <span className="sr-only">Active company</span>
                  <select
                    aria-label="Active company"
                    value={session?.companyId ?? ''}
                    disabled={switchingCompany || companies.length <= 1}
                    onChange={(e) => void handleCompanyChange(e.target.value)}
                    className="h-7 max-w-[240px] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-80"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="truncate">{session?.company?.name ?? 'Workspace'}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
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

            <Button
              variant="ghost"
              size="sm"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="h-8 text-xs gap-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{signingOut ? 'Signing out…' : t.signOut}</span>
            </Button>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 md:hidden flex">
            <button
              type="button"
              aria-label="Close navigation menu"
              tabIndex={-1}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div
              ref={mobileMenuDialogRef}
              id="mobile-navigation-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mobile-navigation-title"
              className="relative w-64 max-w-[80%] bg-white dark:bg-slate-900 h-full p-4 flex flex-col z-50"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <span id="mobile-navigation-title" className="font-bold text-sm">
                  {t.appName}
                </span>
                <button
                  ref={mobileMenuCloseRef}
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-md p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  <X className="h-5 w-5 text-slate-500" aria-hidden="true" />
                </button>
              </div>
              {companies.length > 0 && (
                <div className="py-3 border-b border-slate-100 dark:border-slate-800">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Active company
                  </label>
                  <select
                    value={session?.companyId ?? ''}
                    disabled={switchingCompany || companies.length <= 1}
                    onChange={(e) => void handleCompanyChange(e.target.value)}
                    className="w-full h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-xs"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <nav className="flex-1 overflow-y-auto py-4 space-y-1">
                {navigation.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div key={`${session?.companyId ?? 'none'}-${companyVersion}`}>{children}</div>
        </main>
      </div>
    </div>
  );
}
