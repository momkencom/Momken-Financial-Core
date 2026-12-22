/* Momken Financial Core — Admin Console (XSS-safe DOM builder, zero innerHTML, EN/AR i18n) */
import { SUPPORTED_LOCALES, applyDocumentLocale, getLocale, setLocale, t } from '/console/i18n.js';

const state = {
  boot: null,          // { initialized, requiresBootstrapToken, installation?, companies? }
  csrfToken: null,
  session: null,       // /api/auth/me response
  page: 'overview',    // overview | organization | ledger | users | security | audit
  orgTab: 'companies', // companies | legal-entities | branches
  ledgerTab: 'accounts', // accounts | journals | reports | settings
  usersTab: 'users',   // users | roles
  authTab: 'login',    // login | activate | reset
  bootstrapStep: 0,
  bootstrapDraft: {
    installationName: '',
    companyCode: 'MAIN',
    companyName: '',
    legalEntityCode: 'LE-01',
    legalEntityName: '',
    branchCode: 'HQ',
    branchName: 'Head Office',
    username: 'admin',
    password: '',
    bootstrapToken: '',
  },
  selectedCompanyId: '',
  mobileMenuOpen: false,
  data: {
    companies: [],
    legalEntities: [],
    branches: [],
    users: [],
    roles: [],
    permissions: [],
    sessions: [],
    mfaStatus: null,
    mfaPolicy: null,
    licensing: null,
    licensingHistory: [],
    audit: { items: [], total: 0, limit: 25, offset: 0, actions: [] },
    auditVerification: null,
    financeSettings: null,
    periods: [],
    accounts: [],
    journals: { items: [], total: 0, limit: 25, offset: 0 },
    trialBalance: null,
    financialStatements: null,
    accountLedger: null,
  },
  accountFilters: {
    accountType: '',
    search: '',
  },
  journalFilters: {
    status: '',
    branchId: '',
    fromDate: '',
    toDate: '',
    search: '',
    offset: 0,
    limit: 25,
  },
  reportFilters: {
    mode: 'trial-balance',
    fromDate: '',
    toDate: '',
    branchId: '',
    accountId: '',
  },
  periodsYear: new Date().getUTCFullYear(),
  auditFilters: {
    search: '',
    action: '',
    from: '',
    to: '',
    offset: 0,
    limit: 25,
  },
  loading: {},
  mfaEnrollment: null, // { secret, provisioningUri, expiresAt }
  recoveryCodes: null, // string[]
  sessionTiming: null, // { id, expiresAtMs, maxExpiresAtMs, idleTimeoutSeconds, idleWarningSeconds, clockOffsetMs, extending, bannerScrolledIntoView }
  authNotice: '',
};

let sessionTimerId = null;

const appRoot = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');
const modalRoot = document.getElementById('modal-root');

function h(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === 'className') {
        node.className = String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dk, dv] of Object.entries(val)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === 'checked' || key === 'disabled' || key === 'required' || key === 'selected' || key === 'readOnly') {
        node[key] = Boolean(val);
      } else if (key === 'value') {
        node.value = String(val);
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  const append = (item) => {
    if (item === null || item === undefined || item === false) return;
    if (Array.isArray(item)) {
      for (const nested of item) append(nested);
    } else if (item instanceof Node) {
      node.appendChild(item);
    } else {
      node.appendChild(document.createTextNode(String(item)));
    }
  };
  for (const child of children) append(child);
  return node;
}

function buildLanguageSelector(dark = false) {
  const current = getLocale();
  return h(
    'select',
    {
      className: `lang-select ${dark ? 'dark' : ''}`,
      'aria-label': t('language'),
      onChange: (e) => {
        if (setLocale(e.target.value)) {
          const slot = document.getElementById('session-banner-slot');
          if (slot) {
            slot.dataset.bannerMode = '';
            slot.replaceChildren();
          }
          render();
        }
      },
    },
    ...SUPPORTED_LOCALES.map((loc) =>
      h('option', { value: loc.code, selected: loc.code === current }, loc.label),
    ),
  );
}

function showToast(message, kind = 'info') {
  const item = h('div', { className: `toast ${kind}` }, message);
  toastRoot.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 4200);
}

async function copyText(text, label = t('copiedClipboard')) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label, 'ok');
  } catch {
    showToast(t('copyManual'), 'info');
  }
}

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function getDecimalPlaces() {
  const dp = state.data.financeSettings?.decimalPlaces;
  return Number.isInteger(dp) ? dp : 2;
}

function fmtMoney(minor, decimals = getDecimalPlaces(), currency = '') {
  const factor = 10 ** decimals;
  const val = (Number(minor || 0) / factor).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return currency ? `${currency} ${val}` : val;
}

function parseMajorToMinor(raw, decimals = getDecimalPlaces()) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return 0;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return Math.round(n * (10 ** decimals));
}

function minorToInput(minor, decimals = getDecimalPlaces()) {
  return (Number(minor || 0) / (10 ** decimals)).toFixed(decimals);
}

function shortHash(hash) {
  if (!hash) return '—';
  return hash.length > 20 ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : hash;
}

function hasPerm(code) {
  return Boolean(state.session?.permissions?.includes(code));
}

function hasAnyPerm(...codes) {
  return codes.some((code) => hasPerm(code));
}

function readErrorMessage(payload, fallback) {
  if (!payload) return fallback;
  if (Array.isArray(payload.message)) return payload.message.join(' ');
  if (typeof payload.message === 'string') return payload.message;
  if (typeof payload.error === 'string') return payload.error;
  return fallback;
}

async function ensureCsrf(force = false) {
  if (state.csrfToken && !force) return state.csrfToken;
  const res = await fetch('/api/auth/csrf', { credentials: 'include' });
  if (!res.ok) throw new Error('Unable to initialize CSRF token.');
  const data = await res.json();
  state.csrfToken = data.csrfToken;
  return state.csrfToken;
}

async function api(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const token = await ensureCsrf();
    headers['x-mfc-csrf'] = token;
  }
  let res = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 403 && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !options._retriedCsrf) {
    const preview = await res.clone().json().catch(() => null);
    if (String(preview?.message || '').toLowerCase().includes('csrf')) {
      const fresh = await ensureCsrf(true);
      headers['x-mfc-csrf'] = fresh;
      res = await fetch(path, {
        method,
        headers,
        credentials: 'include',
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    }
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const msg = readErrorMessage(json, `Request failed (${res.status})`);
    if (res.status === 401 && state.session && path !== '/api/auth/login' && /session is invalid|authentication required|session cookie|maximum session lifetime|rotated or revoked/i.test(msg)) {
      handleSessionExpired(t('sessionTimedOut'));
    }
    const err = new Error(msg);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

function fmtCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function stopSessionTimer() {
  if (sessionTimerId !== null) {
    clearInterval(sessionTimerId);
    sessionTimerId = null;
  }
}

function startSessionTimer() {
  stopSessionTimer();
  if (!state.sessionTiming) return;
  sessionTimerId = setInterval(() => {
    updateSessionBannerDom();
  }, 1000);
}

function syncSessionTiming(timing) {
  if (!timing || !timing.expiresAt) {
    state.sessionTiming = null;
    stopSessionTimer();
    updateSessionBannerDom();
    return;
  }
  const nowMs = Date.now();
  const serverNowMs = timing.serverNow ? Date.parse(timing.serverNow) : nowMs;
  const clockOffsetMs = Number.isFinite(serverNowMs) ? serverNowMs - nowMs : 0;
  state.sessionTiming = {
    id: timing.id,
    expiresAtMs: Date.parse(timing.expiresAt),
    maxExpiresAtMs: Date.parse(timing.maxExpiresAt),
    idleTimeoutSeconds: Number(timing.idleTimeoutSeconds) || 900,
    idleWarningSeconds: Number(timing.idleWarningSeconds) || 120,
    clockOffsetMs,
    extending: false,
    bannerScrolledIntoView: false,
  };
  startSessionTimer();
  updateSessionBannerDom();
}

function handleSessionExpired(reason = t('sessionTimedOut')) {
  if (!state.session) return;
  stopSessionTimer();
  state.session = null;
  state.sessionTiming = null;
  state.mfaEnrollment = null;
  state.recoveryCodes = null;
  state.mobileMenuOpen = false;
  state.authNotice = reason;
  closeModal();
  showToast(reason, 'info');
  render();
}

async function signOutCurrentSession(notice = '') {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  stopSessionTimer();
  state.session = null;
  state.sessionTiming = null;
  state.mfaEnrollment = null;
  state.recoveryCodes = null;
  state.mobileMenuOpen = false;
  state.authNotice = notice;
  await loadBootstrapAndSession();
  render();
}

async function extendCurrentSession() {
  const timing = state.sessionTiming;
  if (!timing || timing.extending) return;
  timing.extending = true;
  const bannerBtn = document.getElementById('session-extend-btn');
  if (bannerBtn) {
    bannerBtn.disabled = true;
    bannerBtn.textContent = t('extendingToken');
  }
  const secBtn = document.getElementById('sec-extend-btn');
  if (secBtn) {
    secBtn.disabled = true;
    secBtn.textContent = t('extendingToken');
  }
  try {
    const res = await api('/api/auth/session/extend', { method: 'POST' });
    syncSessionTiming(res.session);
    showToast(t('sessionExtendedOk'), 'ok');
    if (state.page === 'security') {
      state.data.sessions = await api('/api/auth/sessions');
      render();
    }
  } catch (err) {
    if (state.session) showToast(err.message, 'error');
  } finally {
    if (state.sessionTiming) state.sessionTiming.extending = false;
    const latestBannerBtn = document.getElementById('session-extend-btn');
    if (latestBannerBtn) {
      latestBannerBtn.disabled = false;
      latestBannerBtn.textContent = t('extendToken');
    }
    const latestSecBtn = document.getElementById('sec-extend-btn');
    if (latestSecBtn) {
      latestSecBtn.disabled = false;
      latestSecBtn.textContent = t('extendToken');
    }
  }
}

function updateSessionBannerDom() {
  const timing = state.sessionTiming;
  const slot = document.getElementById('session-banner-slot');
  if (!timing || !state.session) {
    if (slot && slot.childElementCount > 0) slot.replaceChildren();
    return;
  }
  const serverNow = Date.now() + timing.clockOffsetMs;
  const remainingMs = timing.expiresAtMs - serverNow;
  if (remainingMs <= 0) {
    handleSessionExpired();
    return;
  }
  const countdownText = fmtCountdown(remainingMs);
  const secCountdown = document.getElementById('sec-session-countdown');
  if (secCountdown) secCountdown.textContent = countdownText;

  if (!slot) return;
  const warningMs = timing.idleWarningSeconds * 1000;
  if (remainingMs > warningMs) {
    timing.bannerScrolledIntoView = false;
    if (slot.childElementCount > 0) slot.replaceChildren();
    return;
  }

  const canExtend = timing.maxExpiresAtMs - serverNow > 5000 && timing.maxExpiresAtMs - timing.expiresAtMs > 1000;
  const existingCountdown = document.getElementById('session-banner-countdown');
  const existingKind = slot.dataset.bannerMode;
  const nextMode = `${getLocale()}:${canExtend ? 'extendable' : 'maxed'}`;
  if (existingCountdown && existingKind === nextMode) {
    existingCountdown.textContent = countdownText;
    return;
  }

  slot.dataset.bannerMode = nextMode;
  const banner = h(
    'div',
    { className: 'session-banner', role: 'alert', 'aria-live': 'polite' },
    h(
      'div',
      { className: 'session-banner-copy' },
      h(
        'div',
        { className: 'session-banner-title' },
        h('span', null, canExtend ? t('sessionExpiringTitle') : t('sessionMaxTitle')),
        h('span', { className: 'meta-line', 'aria-hidden': 'true' }, '·'),
        h('span', { id: 'session-banner-countdown', className: 'session-banner-countdown mono tabular' }, countdownText),
      ),
      h(
        'div',
        { className: 'session-banner-desc' },
        canExtend ? t('sessionExtendDesc') : t('sessionMaxDesc'),
      ),
    ),
    h(
      'div',
      { className: 'session-banner-actions' },
      canExtend
        ? h('button', {
            id: 'session-extend-btn',
            type: 'button',
            className: 'btn btn-primary btn-sm',
            disabled: timing.extending,
            onClick: extendCurrentSession,
          }, timing.extending ? t('extendingToken') : t('extendToken'))
        : null,
      h('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => signOutCurrentSession(''),
      }, t('signOut')),
    ),
  );
  slot.replaceChildren(banner);
  if (!timing.bannerScrolledIntoView && window.innerWidth < 1024) {
    timing.bannerScrolledIntoView = true;
    banner.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(name, extraClass = '') {
  const specs = {
    overview: [
      ['rect', { x: '3', y: '3', width: '7', height: '9', rx: '1' }],
      ['rect', { x: '14', y: '3', width: '7', height: '5', rx: '1' }],
      ['rect', { x: '14', y: '12', width: '7', height: '9', rx: '1' }],
      ['rect', { x: '3', y: '16', width: '7', height: '5', rx: '1' }],
    ],
    organization: [
      ['path', { d: 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z' }],
      ['path', { d: 'M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2' }],
      ['path', { d: 'M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2' }],
      ['path', { d: 'M10 6h4' }],
      ['path', { d: 'M10 10h4' }],
      ['path', { d: 'M10 14h4' }],
      ['path', { d: 'M10 18h4' }],
    ],
    ledger: [
      ['path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20' }],
      ['path', { d: 'M8 7h8' }],
      ['path', { d: 'M8 11h8' }],
      ['path', { d: 'M8 15h5' }],
    ],
    users: [
      ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
      ['circle', { cx: '9', cy: '7', r: '4' }],
      ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }],
      ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }],
    ],
    security: [
      ['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }],
      ['path', { d: 'm9 12 2 2 4-4' }],
    ],
    audit: [
      ['path', { d: 'M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z' }],
      ['polyline', { points: '14 2 14 8 20 8' }],
      ['line', { x1: '16', y1: '13', x2: '8', y2: '13' }],
      ['line', { x1: '16', y1: '17', x2: '8', y2: '17' }],
      ['line', { x1: '10', y1: '9', x2: '8', y2: '9' }],
    ],
    docs: [
      ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
      ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }],
    ],
    logout: [
      ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
      ['polyline', { points: '16 17 21 12 16 7' }],
      ['line', { x1: '21', y1: '12', x2: '9', y2: '12' }],
    ],
    menu: [
      ['line', { x1: '4', y1: '6', x2: '20', y2: '6' }],
      ['line', { x1: '4', y1: '12', x2: '20', y2: '12' }],
      ['line', { x1: '4', y1: '18', x2: '20', y2: '18' }],
    ],
    close: [
      ['path', { d: 'M18 6 6 18' }],
      ['path', { d: 'm6 6 12 12' }],
    ],
  };
  const svg = document.createElementNS(SVG_NS, 'svg');
  if (extraClass) svg.setAttribute('class', extraClass);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of specs[name] || []) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
    svg.appendChild(child);
  }
  return svg;
}

function renderSkeleton(rows = 4) {
  const widths = ['92%', '74%', '86%', '64%', '80%'];
  return h(
    'div',
    { className: 'skeleton-wrap', 'aria-busy': 'true', 'aria-label': t('loadingRecords') },
    ...Array.from({ length: rows }, (_, i) =>
      h('div', { className: 'skeleton-line', style: `width:${widths[i % widths.length]};` }),
    ),
  );
}

function renderResponsiveData(tableNode, cardNodes) {
  return [
    h('div', { className: 'desktop-table-wrap' }, tableNode),
    h('div', { className: 'mobile-card-list' }, ...cardNodes),
  ];
}

/* Modal helpers */
function closeModal() {
  modalRoot.replaceChildren();
}

function openModal({ title, body, footer, wide = false }) {
  closeModal();
  const backdrop = h(
    'div',
    {
      className: 'modal-backdrop',
      role: 'dialog',
      'aria-modal': 'true',
      onClick: (e) => { if (e.target === backdrop) closeModal(); },
    },
    h(
      'div',
      { className: `modal-card ${wide ? 'wide' : ''}` },
      h('div', { className: 'modal-handle', 'aria-hidden': 'true' }),
      h(
        'div',
        { className: 'modal-head' },
        h('h3', null, title),
        h('button', { type: 'button', className: 'btn-link', onClick: closeModal }, t('close')),
      ),
      h('div', { className: 'modal-body' }, body),
      footer ? h('div', { className: 'modal-foot' }, footer) : null,
    ),
  );
  modalRoot.appendChild(backdrop);
}

function confirmAction({ title, message, confirmLabel = t('confirm'), danger = false, onConfirm }) {
  const errBox = h('div', { className: 'notice error', style: 'display:none;margin-top:12px;' });
  const btn = h('button', {
    type: 'button',
    className: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
    onClick: async () => {
      btn.disabled = true;
      errBox.style.display = 'none';
      try {
        await onConfirm();
        closeModal();
      } catch (e) {
        errBox.textContent = e.message;
        errBox.style.display = 'block';
      } finally {
        btn.disabled = false;
      }
    },
  }, confirmLabel);
  openModal({
    title,
    body: h('div', null, h('p', { style: 'margin:0;' }, message), errBox),
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      btn,
    ],
  });
}

function showTokenModal(title, description, tokenValue, filename) {
  openModal({
    title,
    body: h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'notice warn' }, description),
      h('div', { className: 'secret-box mono' }, tokenValue),
    ),
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => copyText(tokenValue, t('tokenCopied')) }, t('copyToken')),
      filename ? h('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => downloadText(filename, tokenValue, 'text/plain;charset=utf-8'),
      }, t('download')) : null,
      h('button', { type: 'button', className: 'btn btn-primary', onClick: closeModal }, t('done')),
    ],
  });
}

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* Data loaders */
async function loadBootstrapAndSession() {
  state.boot = await api('/api/bootstrap/status');
  if (state.boot.companies?.length && !state.selectedCompanyId) {
    state.selectedCompanyId = state.boot.companies[0].id;
  }
  if (state.boot.initialized) {
    try {
      state.session = await api('/api/auth/me');
      syncSessionTiming(state.session?.session);
    } catch {
      state.session = null;
      syncSessionTiming(null);
    }
  } else {
    state.session = null;
    syncSessionTiming(null);
  }
}

async function loadPageData(page = state.page) {
  if (!state.session) return;
  state.loading[page] = true;
  render();
  try {
    if (page === 'overview') {
      const jobs = [];
      if (hasPerm('organization.read')) {
        jobs.push(api('/api/organization/companies').then((r) => { state.data.companies = r; }));
        jobs.push(api('/api/organization/legal-entities').then((r) => { state.data.legalEntities = r; }));
        jobs.push(api('/api/organization/branches').then((r) => { state.data.branches = r; }));
      }
      if (hasPerm('users.read')) jobs.push(api('/api/rbac/users').then((r) => { state.data.users = r; }));
      if (hasPerm('roles.read')) jobs.push(api('/api/rbac/roles').then((r) => { state.data.roles = r; }));
      if (hasPerm('audit.read')) jobs.push(api('/api/accounts/audit-events?limit=8').then((r) => { state.data.audit = r; }));
      jobs.push(api('/api/licensing/status').then((r) => { state.data.licensing = r; }));
      await Promise.allSettled(jobs);
    } else if (page === 'organization' && hasPerm('organization.read')) {
      const [companies, legalEntities, branches] = await Promise.all([
        api('/api/organization/companies'),
        api('/api/organization/legal-entities'),
        api('/api/organization/branches'),
      ]);
      state.data.companies = companies;
      state.data.legalEntities = legalEntities;
      state.data.branches = branches;
    } else if (page === 'ledger') {
      const jobs = [];
      const canReadFinance = hasAnyPerm('finance.settings.manage', 'ledger.accounts.read', 'ledger.journals.read', 'ledger.periods.manage', 'ledger.reports.read');
      const canReadAccounts = hasAnyPerm('ledger.accounts.read', 'ledger.journals.create', 'ledger.reports.read');
      const canReadJournals = hasAnyPerm('ledger.journals.read', 'ledger.reports.read');
      const canReadPeriods = hasAnyPerm('ledger.periods.manage', 'ledger.journals.read', 'ledger.accounts.read', 'ledger.reports.read');

      if (hasPerm('organization.read')) {
        jobs.push(api('/api/organization/branches').then((r) => { state.data.branches = r; }));
        jobs.push(api('/api/organization/legal-entities').then((r) => { state.data.legalEntities = r; }));
      }
      if (canReadFinance) jobs.push(api('/api/finance/settings').then((r) => { state.data.financeSettings = r; }));
      if (canReadPeriods) jobs.push(api(`/api/finance/periods?fiscalYear=${state.periodsYear}`).then((r) => { state.data.periods = r; }));
      if (canReadAccounts) {
        const aqs = new URLSearchParams();
        if (state.accountFilters.accountType) aqs.set('accountType', state.accountFilters.accountType);
        if (state.accountFilters.search) aqs.set('search', state.accountFilters.search);
        const query = aqs.toString();
        jobs.push(api(`/api/ledger/accounts${query ? `?${query}` : ''}`).then((r) => { state.data.accounts = r; }));
      }
      if (canReadJournals) {
        const jqs = new URLSearchParams();
        if (state.journalFilters.status) jqs.set('status', state.journalFilters.status);
        if (state.journalFilters.branchId) jqs.set('branchId', state.journalFilters.branchId);
        if (state.journalFilters.fromDate) jqs.set('fromDate', state.journalFilters.fromDate);
        if (state.journalFilters.toDate) jqs.set('toDate', state.journalFilters.toDate);
        if (state.journalFilters.search) jqs.set('search', state.journalFilters.search);
        jqs.set('limit', String(state.journalFilters.limit));
        jqs.set('offset', String(state.journalFilters.offset));
        jobs.push(api(`/api/ledger/journals?${jqs.toString()}`).then((r) => { state.data.journals = r; }));
      }
      if (state.ledgerTab === 'reports' && hasPerm('ledger.reports.read')) {
        const rqs = new URLSearchParams();
        if (state.reportFilters.fromDate) rqs.set('fromDate', state.reportFilters.fromDate);
        if (state.reportFilters.toDate) rqs.set('toDate', state.reportFilters.toDate);
        if (state.reportFilters.branchId) rqs.set('branchId', state.reportFilters.branchId);
        const qsStr = rqs.toString();
        if (state.reportFilters.mode === 'trial-balance') {
          jobs.push(api(`/api/ledger/reports/trial-balance${qsStr ? `?${qsStr}` : ''}`).then((r) => { state.data.trialBalance = r; }));
        } else if (state.reportFilters.mode === 'statements') {
          jobs.push(api(`/api/ledger/reports/financial-statements${qsStr ? `?${qsStr}` : ''}`).then((r) => { state.data.financialStatements = r; }));
        } else if (state.reportFilters.mode === 'account-ledger' && state.reportFilters.accountId) {
          jobs.push(api(`/api/ledger/reports/account-ledger/${state.reportFilters.accountId}${qsStr ? `?${qsStr}` : ''}`).then((r) => { state.data.accountLedger = r; }));
        }
      }
      await Promise.allSettled(jobs);
    } else if (page === 'users') {
      const jobs = [];
      if (hasPerm('users.read')) jobs.push(api('/api/rbac/users').then((r) => { state.data.users = r; }));
      if (hasPerm('roles.read')) jobs.push(api('/api/rbac/roles').then((r) => { state.data.roles = r; }));
      if (hasPerm('rbac.permissions.read')) jobs.push(api('/api/rbac/permissions').then((r) => { state.data.permissions = r; }));
      if (hasPerm('organization.read')) jobs.push(api('/api/organization/branches').then((r) => { state.data.branches = r; }));
      await Promise.all(jobs);
    } else if (page === 'security') {
      const jobs = [
        api('/api/auth/mfa/status').then((r) => { state.data.mfaStatus = r; }),
        api('/api/auth/sessions').then((r) => { state.data.sessions = r; }),
        api('/api/licensing/status').then((r) => { state.data.licensing = r; }),
      ];
      if (hasAnyPerm('organization.read', 'roles.read', 'audit.read')) {
        jobs.push(api('/api/licensing/history').then((r) => { state.data.licensingHistory = r; }));
      }
      if (state.session.isAdministrator) {
        jobs.push(api('/api/rbac/security/mfa/policy').then((r) => { state.data.mfaPolicy = r; }));
      }
      await Promise.allSettled(jobs);
    } else if (page === 'audit' && hasPerm('audit.read')) {
      const qs = new URLSearchParams();
      if (state.auditFilters.search) qs.set('search', state.auditFilters.search);
      if (state.auditFilters.action) qs.set('action', state.auditFilters.action);
      if (state.auditFilters.from) qs.set('from', new Date(state.auditFilters.from).toISOString());
      if (state.auditFilters.to) {
        const end = new Date(state.auditFilters.to);
        end.setHours(23, 59, 59, 999);
        qs.set('to', end.toISOString());
      }
      qs.set('limit', String(state.auditFilters.limit));
      qs.set('offset', String(state.auditFilters.offset));
      const [auditData, verifyData] = await Promise.all([
        api(`/api/accounts/audit-events?${qs.toString()}`),
        api('/api/accounts/audit-events/verify').catch(() => null),
      ]);
      state.data.audit = auditData;
      if (verifyData) state.data.auditVerification = verifyData;
    }
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    state.loading[page] = false;
    render();
  }
}

function navigate(page) {
  state.page = page;
  state.mobileMenuOpen = false;
  render();
  loadPageData(page);
}

/* Entry Aside Shared Frame */
function entryAside(headline, copy, bullets) {
  return h(
    'aside',
    { className: 'entry-aside' },
    h(
      'div',
      { className: 'entry-aside-top' },
      h('div', { className: 'entry-brand' }, t('brand')),
      h(
        'div',
        { className: 'entry-footer' },
        h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer' }, t('openApiDocs')),
        h('span', null, '·'),
        h('a', { href: '/api/health/ready', target: '_blank', rel: 'noopener noreferrer' }, t('readiness')),
        buildLanguageSelector(true),
      ),
    ),
    h(
      'div',
      { className: 'entry-copy' },
      h('h1', null, headline),
      h('p', null, copy),
      h('ul', { className: 'entry-list' }, ...bullets.map((b) => h('li', null, b))),
    ),
  );
}

/* 1. Guided First-Install Bootstrap Wizard */
function renderBootstrapView() {
  const step = state.bootstrapStep;
  const draft = state.bootstrapDraft;
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });

  const steps = [
    { label: t('bsStep1Label'), title: t('bsStep1Title') },
    { label: t('bsStep2Label'), title: t('bsStep2Title') },
    { label: t('bsStep3Label'), title: t('bsStep3Title') },
  ];

  const setField = (key) => (e) => { draft[key] = e.target.value; };

  let stepFields;
  if (step === 0) {
    stepFields = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'field' },
        h('label', { for: 'bs-inst' }, t('bsInstName')),
        h('input', { id: 'bs-inst', type: 'text', required: true, maxlength: 160, placeholder: t('bsInstPlaceholder'), value: draft.installationName, onInput: setField('installationName') }),
      ),
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-ccode' }, t('bsCompCode')),
          h('input', { id: 'bs-ccode', type: 'text', required: true, maxlength: 40, placeholder: 'MAIN', value: draft.companyCode, onInput: setField('companyCode') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-cname' }, t('bsCompName')),
          h('input', { id: 'bs-cname', type: 'text', required: true, maxlength: 200, placeholder: t('bsCompNamePlaceholder'), value: draft.companyName, onInput: setField('companyName') }),
        ),
      ),
    );
  } else if (step === 1) {
    stepFields = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-lcode' }, t('bsLeCode')),
          h('input', { id: 'bs-lcode', type: 'text', required: true, maxlength: 40, placeholder: 'LE-01', value: draft.legalEntityCode, onInput: setField('legalEntityCode') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-lname' }, t('bsLeName')),
          h('input', { id: 'bs-lname', type: 'text', required: true, maxlength: 200, placeholder: t('bsLeNamePlaceholder'), value: draft.legalEntityName, onInput: setField('legalEntityName') }),
        ),
      ),
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-bcode' }, t('bsBranchCode')),
          h('input', { id: 'bs-bcode', type: 'text', required: true, maxlength: 40, placeholder: 'HQ', value: draft.branchCode, onInput: setField('branchCode') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-bname' }, t('bsBranchName')),
          h('input', { id: 'bs-bname', type: 'text', required: true, maxlength: 200, placeholder: t('bsBranchNamePlaceholder'), value: draft.branchName, onInput: setField('branchName') }),
        ),
      ),
    );
  } else {
    stepFields = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-user' }, t('bsAdminUser')),
          h('input', { id: 'bs-user', type: 'text', required: true, minlength: 3, maxlength: 120, value: draft.username, onInput: setField('username') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-pass' }, t('bsAdminPass')),
          h('input', { id: 'bs-pass', type: 'password', required: true, minlength: 14, maxlength: 256, autocomplete: 'new-password', placeholder: t('bsAdminPassPlaceholder'), value: draft.password, onInput: setField('password') }),
          h('div', { className: 'hint' }, t('bsAdminPassHint')),
        ),
      ),
      state.boot?.requiresBootstrapToken
        ? h('div', { className: 'field' },
            h('label', { for: 'bs-token' }, t('bsTokenLabel')),
            h('input', { id: 'bs-token', type: 'password', required: true, placeholder: t('bsTokenPlaceholder'), value: draft.bootstrapToken, onInput: setField('bootstrapToken') }),
          )
        : h('div', { className: 'notice' }, t('bsLockoutNotice')),
    );
  }

  const onSubmit = async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    if (step === 0) {
      if (!draft.installationName.trim() || !draft.companyCode.trim() || !draft.companyName.trim()) {
        errBox.textContent = t('bsErrStep1');
        errBox.style.display = 'block';
        return;
      }
      state.bootstrapStep = 1;
      render();
      return;
    }
    if (step === 1) {
      if (!draft.legalEntityCode.trim() || !draft.legalEntityName.trim() || !draft.branchCode.trim() || !draft.branchName.trim()) {
        errBox.textContent = t('bsErrStep2');
        errBox.style.display = 'block';
        return;
      }
      state.bootstrapStep = 2;
      render();
      return;
    }
    if (draft.username.trim().length < 3) {
      errBox.textContent = t('bsErrUserLen');
      errBox.style.display = 'block';
      return;
    }
    if (draft.password.length < 14) {
      errBox.textContent = t('bsErrPassLen');
      errBox.style.display = 'block';
      return;
    }
    const btn = e.submitter;
    if (btn) btn.disabled = true;
    try {
      const payload = {
        installationName: draft.installationName.trim(),
        companyCode: draft.companyCode.trim(),
        companyName: draft.companyName.trim(),
        legalEntityCode: draft.legalEntityCode.trim(),
        legalEntityName: draft.legalEntityName.trim(),
        branchCode: draft.branchCode.trim(),
        branchName: draft.branchName.trim(),
        username: draft.username.trim(),
        password: draft.password,
      };
      if (state.boot?.requiresBootstrapToken) payload.bootstrapToken = draft.bootstrapToken;
      const result = await api('/api/bootstrap/initialize', { method: 'POST', body: payload });
      state.selectedCompanyId = result.companyId;
      state.bootstrapDraft.password = '';
      showToast(t('bsInitOk'), 'ok');
      await loadBootstrapAndSession();
      render();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.style.display = 'block';
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  return h(
    'div',
    { className: 'entry-shell' },
    entryAside(
      t('bsAsideTitle'),
      t('bsAsideCopy'),
      [t('bsBullet1'), t('bsBullet2'), t('bsBullet3')],
    ),
    h(
      'main',
      { className: 'entry-main' },
      h(
        'form',
        { className: 'entry-panel', onSubmit },
        h('h2', null, t('bsTitle')),
        h('p', { className: 'subtitle' }, t('bsSubtitle')),
        h(
          'div',
          { className: 'stepper', role: 'tablist' },
          ...steps.map((stepMeta, idx) =>
            h('button', {
              type: 'button',
              role: 'tab',
              title: stepMeta.title,
              'aria-selected': idx === step ? 'true' : 'false',
              className: `step-tab ${idx === step ? 'active' : idx < step ? 'done' : ''}`,
              onClick: () => { if (idx <= step) { state.bootstrapStep = idx; render(); } },
            }, stepMeta.label),
          ),
        ),
        stepFields,
        errBox,
        h(
          'div',
          { className: 'actions-row', style: 'justify-content:space-between;margin-top:22px;' },
          step > 0
            ? h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { state.bootstrapStep -= 1; render(); } }, t('back'))
            : h('span'),
          h('button', { type: 'submit', className: 'btn btn-primary' }, step < 2 ? t('continue') : t('bsInitBtn')),
        ),
      ),
    ),
  );
}

/* 2. Sign-In / Activate / Reset Password View */
function renderAuthView() {
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const okBox = h('div', { className: 'notice success', style: 'display:none;' });
  const companies = state.boot?.companies || [];
  const installation = state.boot?.installation;

  let formBody;
  if (state.authTab === 'login') {
    const companySel = h(
      'select',
      { id: 'li-company', required: true, onChange: (e) => { state.selectedCompanyId = e.target.value; } },
      ...companies.map((c) => h('option', { value: c.id, selected: c.id === state.selectedCompanyId }, `${c.code} — ${c.name}`)),
    );
    const userInput = h('input', { id: 'li-user', type: 'text', required: true, autocomplete: 'username', placeholder: 'admin', value: state.bootstrapDraft.username || '' });
    const passInput = h('input', { id: 'li-pass', type: 'password', required: true, autocomplete: 'current-password', placeholder: t('authPasswordPlaceholder') });
    const mfaType = h('select', { id: 'li-mfatype' },
      h('option', { value: 'none' }, t('authMfaNone')),
      h('option', { value: 'totp' }, t('authMfaTotp')),
      h('option', { value: 'recovery' }, t('authMfaRecovery')),
    );
    const mfaInput = h('input', { id: 'li-mfa', type: 'text', autocomplete: 'one-time-code', placeholder: t('authMfaCodePlaceholder') });
    const mfaField = h('div', { className: 'field', style: 'display:none;' }, h('label', { for: 'li-mfa' }, t('authMfaCodeLabel')), mfaInput);
    mfaType.addEventListener('change', () => {
      mfaField.style.display = mfaType.value === 'none' ? 'none' : 'flex';
      mfaInput.placeholder = mfaType.value === 'totp' ? '123456' : 'xxxxxxxx-xxxxxxxx-xxxxxxxx-xxxxxxxx';
    });

    formBody = h(
      'form',
      {
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.style.display = 'none';
          const btn = e.submitter;
          if (btn) btn.disabled = true;
          try {
            const payload = {
              installationId: installation.id,
              companyId: companySel.value,
              username: userInput.value.trim(),
              password: passInput.value,
            };
            if (mfaType.value === 'totp' && mfaInput.value.trim()) payload.totpCode = mfaInput.value.trim();
            if (mfaType.value === 'recovery' && mfaInput.value.trim()) payload.recoveryCode = mfaInput.value.trim();
            await api('/api/auth/login', { method: 'POST', body: payload });
            state.authNotice = '';
            state.session = await api('/api/auth/me');
            syncSessionTiming(state.session?.session);
            state.page = 'overview';
            render();
            await loadPageData('overview');
          } catch (err) {
            errBox.textContent = err.message;
            errBox.style.display = 'block';
          } finally {
            if (btn) btn.disabled = false;
          }
        },
      },
      h('div', { className: 'field' }, h('label', { for: 'li-company' }, t('authCompany')), companySel),
      h('div', { className: 'field' }, h('label', { for: 'li-user' }, t('authUsername')), userInput),
      h('div', { className: 'field' }, h('label', { for: 'li-pass' }, t('authPassword')), passInput),
      h('div', { className: 'field' }, h('label', { for: 'li-mfatype' }, t('authMfaType')), mfaType),
      mfaField,
      errBox,
      okBox,
      h('button', { type: 'submit', className: 'btn btn-primary', style: 'width:100%;margin-top:4px;' }, t('authTabLogin')),
    );
  } else {
    const isActivate = state.authTab === 'activate';
    const tokenInput = h('input', { id: 'tok-val', type: 'text', required: true, minlength: 80, placeholder: t('authTokenPlaceholder') });
    const passInput = h('input', { id: 'tok-pass', type: 'password', required: true, minlength: 12, autocomplete: 'new-password', placeholder: t('authNewPasswordPlaceholder') });
    formBody = h(
      'form',
      {
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.style.display = 'none';
          okBox.style.display = 'none';
          const btn = e.submitter;
          if (btn) btn.disabled = true;
          try {
            await api(isActivate ? '/api/auth/activate' : '/api/auth/reset-password', {
              method: 'POST',
              body: { token: tokenInput.value.trim(), password: passInput.value },
            });
            okBox.textContent = isActivate ? t('authActivateOk') : t('authResetOk');
            okBox.style.display = 'block';
            tokenInput.value = '';
            passInput.value = '';
          } catch (err) {
            errBox.textContent = err.message;
            errBox.style.display = 'block';
          } finally {
            if (btn) btn.disabled = false;
          }
        },
      },
      h('div', { className: 'field' }, h('label', { for: 'tok-val' }, isActivate ? t('authInviteToken') : t('authResetToken')), tokenInput),
      h('div', { className: 'field' }, h('label', { for: 'tok-pass' }, t('authNewPassword')), passInput,
        h('div', { className: 'hint' }, t('authNewPasswordHint'))),
      errBox,
      okBox,
      h('button', { type: 'submit', className: 'btn btn-primary', style: 'width:100%;margin-top:4px;' }, isActivate ? t('authActivateBtn') : t('authResetBtn')),
    );
  }

  return h(
    'div',
    { className: 'entry-shell' },
    entryAside(
      installation?.name || t('authAsideTitleFallback'),
      t('authAsideCopy'),
      [t('authBullet1'), t('authBullet2'), t('authBullet3')],
    ),
    h(
      'main',
      { className: 'entry-main' },
      h(
        'div',
        { className: 'entry-panel narrow' },
        h('h2', null, state.authTab === 'login' ? t('authTitleLogin') : state.authTab === 'activate' ? t('authTitleActivate') : t('authTitleReset')),
        h('p', { className: 'subtitle' }, installation ? t('authSubInstall', { name: installation.name }) : t('authSubFallback')),
        state.authNotice ? h('div', { className: 'notice warn', style: 'margin-bottom:16px;' }, state.authNotice) : null,
        h(
          'div',
          { className: 'segmented', style: 'margin-bottom:20px;width:100%;' },
          h('button', { type: 'button', style: 'flex:1;', className: `seg-btn ${state.authTab === 'login' ? 'active' : ''}`, onClick: () => { state.authTab = 'login'; state.authNotice = ''; render(); } }, t('authTabLogin')),
          h('button', { type: 'button', style: 'flex:1;', className: `seg-btn ${state.authTab === 'activate' ? 'active' : ''}`, onClick: () => { state.authTab = 'activate'; state.authNotice = ''; render(); } }, t('authTabActivate')),
          h('button', { type: 'button', style: 'flex:1;', className: `seg-btn ${state.authTab === 'reset' ? 'active' : ''}`, onClick: () => { state.authTab = 'reset'; state.authNotice = ''; render(); } }, t('authTabReset')),
        ),
        formBody,
      ),
    ),
  );
}

/* 3. Workspace Views */
function renderOverview() {
  const company = state.session.company;
  const recentAudit = state.data.audit?.items || [];
  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null,
        h('h1', null, company ? company.name : t('navOverview')),
        h('p', null, `${state.session.installation?.name || ''} · ${company?.code || ''} · ${state.session.user.mfaEnabled ? t('mfaEnabledLabel') : t('mfaNotEnrolledLabel')}`),
      ),
      h(
        'div',
        { className: 'actions-row' },
        h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer', className: 'btn btn-secondary' }, t('apiReference')),
        hasPerm('users.manage') ? h('button', { type: 'button', className: 'btn btn-primary', onClick: () => { navigate('users'); setTimeout(openInviteModal, 50); } }, t('inviteUser')) : null,
      ),
    ),
    h(
      'section',
      { className: 'kpi-strip' },
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, t('kpiCompanies')),
        h('div', { className: 'kpi-value' }, hasPerm('organization.read') ? state.data.companies.length : '—'),
        h('div', { className: 'kpi-note' }, t('kpiCompaniesNote', { count: state.data.legalEntities.length })),
      ),
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, t('kpiBranches')),
        h('div', { className: 'kpi-value' }, hasPerm('organization.read') ? state.data.branches.length : '—'),
        h('div', { className: 'kpi-note' }, t('kpiBranchesNote')),
      ),
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, t('kpiUsersRoles')),
        h('div', { className: 'kpi-value' }, hasPerm('users.read') ? state.data.users.length : '—'),
        h('div', { className: 'kpi-note' }, t('kpiUsersRolesNote', { count: state.data.roles.length })),
      ),
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, t('kpiAuditEvents')),
        h('div', { className: 'kpi-value' }, hasPerm('audit.read') ? (state.data.audit?.total ?? 0) : '—'),
        h('div', { className: 'kpi-note' }, company?.mfaRequired ? t('kpiMfaMandatory') : t('kpiMfaOptional')),
      ),
    ),
    h(
      'div',
      { className: 'grid-2' },
      h(
        'section',
        { className: 'panel' },
        h('div', { className: 'panel-header' }, h('h2', null, t('recentAuditTitle')), h('button', { type: 'button', className: 'btn-link', onClick: () => navigate('audit') }, t('viewAll'))),
        recentAudit.length
          ? renderResponsiveData(
              h(
                'table',
                { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, t('colAction')), h('th', null, t('colActor')), h('th', null, t('colTimeUtc')))),
                h('tbody', null, ...recentAudit.slice(0, 6).map((row) =>
                  h('tr', null,
                    h('td', { className: 'strong mono small' }, row.action),
                    h('td', null, row.actorUsername || t('systemActor')),
                    h('td', { className: 'mono small muted nowrap' }, fmtDate(row.createdAt)),
                  ),
                )),
              ),
              recentAudit.slice(0, 6).map((row) =>
                h('div', { className: 'mobile-item-card' },
                  h('div', { className: 'mobile-item-head' },
                    h('div', { className: 'mobile-item-title mono small' }, row.action),
                    h('span', { className: 'meta-line mono nowrap' }, fmtDate(row.createdAt).slice(11)),
                  ),
                  h('div', { className: 'mobile-item-meta' },
                    t('actorInline', { name: row.actorUsername || t('systemActor') }),
                    row.targetUsername ? ` · ${t('targetInline', { name: row.targetUsername })}` : '',
                    ` · ${fmtDate(row.createdAt).slice(0, 10)}`,
                  ),
                ),
              ),
            )
          : state.loading.overview
            ? renderSkeleton(4)
            : h('div', { className: 'empty-state' }, h('strong', null, t('noAuditYet')), h('span', null, t('noAuditDesc'))),
      ),
      h(
        'section',
        { className: 'panel' },
        h('div', { className: 'panel-header' }, h('h2', null, t('shortcutsTitle'))),
        h(
          'div',
          { className: 'quick-list' },
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, t('shortcutSecTitle')), h('div', { className: 'quick-desc' }, state.session.user.mfaEnabled ? t('shortcutSecEnabled') : t('shortcutSecDisabled'))),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('security') }, t('open')),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, t('shortcutLedgerTitle')), h('div', { className: 'quick-desc' }, t('shortcutLedgerDesc'))),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('ledger') }, t('open')),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, t('shortcutOrgTitle')), h('div', { className: 'quick-desc' }, t('shortcutOrgDesc'))),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('organization') }, t('manage')),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, t('shortcutUsersTitle')), h('div', { className: 'quick-desc' }, t('shortcutUsersDesc'))),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('users') }, t('manage')),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, t('shortcutDocsTitle')), h('div', { className: 'quick-desc' }, t('shortcutDocsDesc'))),
            h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer', className: 'btn btn-secondary btn-sm' }, t('launch')),
          ),
        ),
      ),
    ),
  );
}

/* Organization View & Modals */
function openOrgModal(kind, existing = null) {
  const isCompany = kind === 'company';
  const label = isCompany ? t('orgCompany') : kind === 'legal-entity' ? t('orgLegalEntity') : t('orgBranch');
  const endpoint = isCompany ? '/api/organization/companies' : kind === 'legal-entity' ? '/api/organization/legal-entities' : '/api/organization/branches';
  const codeInput = h('input', { type: 'text', required: true, maxlength: 40, placeholder: 'CODE', value: existing?.code || '' });
  const nameInput = h('input', { type: 'text', required: true, maxlength: 200, placeholder: t('orgName'), value: existing?.name || '' });
  const activeInput = isCompany && existing ? h('input', { type: 'checkbox', checked: existing.isActive, disabled: existing.id === state.session.companyId }) : null;
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });

  const form = h(
    'form',
    {
      id: 'org-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        const body = { code: codeInput.value.trim(), name: nameInput.value.trim() };
        if (activeInput) body.isActive = activeInput.checked;
        try {
          await api(existing ? `${endpoint}/${existing.id}` : endpoint, { method: existing ? 'PATCH' : 'POST', body });
          closeModal();
          showToast(t(existing ? 'orgUpdated' : 'orgCreated', { label }), 'ok');
          if (isCompany) {
            state.session = await api('/api/auth/me');
            syncSessionTiming(state.session?.session);
            state.boot = await api('/api/bootstrap/status');
          }
          await loadPageData('organization');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, t('orgCode')), codeInput, h('div', { className: 'hint' }, t('orgCodeHint'))),
    h('div', { className: 'field' }, h('label', null, t('orgName')), nameInput),
    activeInput ? h('label', { className: 'check-row' }, activeInput, h('div', null, h('div', { className: 'check-title' }, t('orgActiveCompanyLabel')), h('div', { className: 'check-desc' }, t('orgActiveCompanyHint')))) : null,
    errBox,
  );

  openModal({
    title: t(existing ? 'orgEditTitle' : 'orgCreateTitle', { label }),
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'org-form', className: 'btn btn-primary' }, existing ? t('saveChanges') : t('orgCreateBtn', { label })),
    ],
  });
}

function renderOrganization() {
  if (!hasPerm('organization.read')) {
    return h('div', { className: 'content' }, h('div', { className: 'notice warn' }, t('orgNoPerm')));
  }
  const canManage = hasPerm('organization.manage');
  const tab = state.orgTab;
  let tableContent;
  let createBtn = null;

  if (tab === 'companies') {
    if (canManage) createBtn = h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openOrgModal('company') }, t('orgNewCompany'));
    tableContent = state.data.companies.length
      ? renderResponsiveData(
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, t('orgCode')), h('th', null, t('orgCompanyName')), h('th', null, t('orgStatus')), h('th', { className: 'num' }, t('orgEntities')), h('th', { className: 'num' }, t('orgBranches')), h('th', { className: 'num' }, t('orgMembers')), canManage ? h('th', { className: 'num' }, t('orgActions')) : null)),
            h('tbody', null, ...state.data.companies.map((c) =>
              h('tr', null,
                h('td', { className: 'mono strong' }, c.code),
                h('td', null, c.name, c.id === state.session.companyId ? h('span', { className: 'meta-line' }, t('orgActiveContextInline')) : null),
                h('td', null, h('span', { className: c.isActive ? 'state-ok' : 'state-muted' }, c.isActive ? t('orgActive') : t('orgInactive'))),
                h('td', { className: 'num' }, c._count?.legalEntities ?? 0),
                h('td', { className: 'num' }, c._count?.branches ?? 0),
                h('td', { className: 'num' }, c._count?.memberships ?? 0),
                canManage ? h('td', { className: 'num' }, h('button', { type: 'button', className: 'btn-link', onClick: () => openOrgModal('company', c) }, t('edit'))) : null,
              ),
            )),
          ),
          state.data.companies.map((c) =>
            h('div', { className: 'mobile-item-card' },
              h('div', { className: 'mobile-item-head' },
                h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, c.code), ` · ${c.name}`),
                h('span', { className: c.isActive ? 'state-ok' : 'state-muted' }, c.isActive ? t('orgActive') : t('orgInactive')),
              ),
              h('div', { className: 'mobile-item-meta tabular' },
                t('orgCountsMobile', { entities: c._count?.legalEntities ?? 0, branches: c._count?.branches ?? 0, members: c._count?.memberships ?? 0 }),
                c.id === state.session.companyId ? t('orgCurrentContextInline') : '',
              ),
              canManage ? h('div', { className: 'mobile-item-actions' },
                h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openOrgModal('company', c) }, t('orgEditCompany')),
              ) : null,
            ),
          ),
        )
      : state.loading.organization
        ? renderSkeleton(4)
        : h('div', { className: 'empty-state' }, h('strong', null, t('orgNoCompanies')));
  } else {
    const isLE = tab === 'legal-entities';
    const items = isLE ? state.data.legalEntities : state.data.branches;
    const kind = isLE ? 'legal-entity' : 'branch';
    const endpoint = isLE ? '/api/organization/legal-entities' : '/api/organization/branches';
    const singular = isLE ? t('orgLegalEntity') : t('orgBranch');
    const newLabel = isLE ? t('orgNewLegalEntity') : t('orgNewBranch');
    if (canManage) createBtn = h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openOrgModal(kind) }, newLabel);
    const deleteItem = (item) => confirmAction({
      title: t('orgDeleteTitle', { label: singular }),
      message: t('orgDeleteMsg', { code: item.code, name: item.name }),
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await api(`${endpoint}/${item.id}`, { method: 'DELETE' });
        showToast(t('orgDeleted', { label: singular }), 'ok');
        await loadPageData('organization');
      },
    });
    tableContent = items.length
      ? renderResponsiveData(
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, t('orgCode')), h('th', null, t('orgName')), h('th', null, 'ID'), canManage ? h('th', { className: 'num' }, t('orgActions')) : null)),
            h('tbody', null, ...items.map((item) =>
              h('tr', null,
                h('td', { className: 'mono strong' }, item.code),
                h('td', null, item.name),
                h('td', { className: 'mono small muted' }, item.id),
                canManage ? h('td', { className: 'num nowrap' },
                  h('button', { type: 'button', className: 'btn-link', onClick: () => openOrgModal(kind, item) }, t('edit')),
                  h('button', { type: 'button', className: 'btn-link danger', onClick: () => deleteItem(item) }, t('delete')),
                ) : null,
              ),
            )),
          ),
          items.map((item) =>
            h('div', { className: 'mobile-item-card' },
              h('div', { className: 'mobile-item-head' },
                h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, item.code), ` · ${item.name}`),
              ),
              h('div', { className: 'mobile-item-meta mono small' }, item.id),
              canManage ? h('div', { className: 'mobile-item-actions' },
                h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openOrgModal(kind, item) }, t('edit')),
                h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => deleteItem(item) }, t('delete')),
              ) : null,
            ),
          ),
        )
      : state.loading.organization
        ? renderSkeleton(4)
        : h('div', { className: 'empty-state' },
            h('strong', null, isLE ? t('orgNoLe') : t('orgNoBranches')),
            h('span', null, t('orgEmptySub', { item: singular, company: state.session.company?.name || t('orgThisCompany') })),
            canManage ? h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openOrgModal(kind) }, newLabel) : null,
          );
  }

  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null,
        h('h1', null, t('navOrg')),
        h('p', null, t('orgSubtitle', { company: state.session.company?.name || '' })),
      ),
      createBtn ? h('div', { className: 'actions-row' }, createBtn) : null,
    ),
    h(
      'div',
      { className: 'segmented' },
      h('button', { type: 'button', className: `seg-btn ${tab === 'companies' ? 'active' : ''}`, onClick: () => { state.orgTab = 'companies'; render(); } }, t('orgTabCompanies')),
      h('button', { type: 'button', className: `seg-btn ${tab === 'legal-entities' ? 'active' : ''}`, onClick: () => { state.orgTab = 'legal-entities'; render(); } }, t('orgTabLegalEntities')),
      h('button', { type: 'button', className: `seg-btn ${tab === 'branches' ? 'active' : ''}`, onClick: () => { state.orgTab = 'branches'; render(); } }, t('orgTabBranches')),
    ),
    h('section', { className: 'panel' }, tableContent),
  );
}

/* Users & Roles View & Modals */
function openInviteModal() {
  const userInput = h('input', { type: 'text', required: true, minlength: 3, maxlength: 120, placeholder: 'finance.analyst' });
  const assignableRoles = (state.data.roles || []).filter((r) => !r.isSystem && !r.mfaRequired);
  const checks = assignableRoles.map((r) => ({ id: r.id, input: h('input', { type: 'checkbox' }), name: r.name }));
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });

  const form = h(
    'form',
    {
      id: 'invite-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        const roleIds = checks.filter((c) => c.input.checked).map((c) => c.id);
        try {
          const result = await api('/api/accounts/invitations', {
            method: 'POST',
            body: { username: userInput.value.trim(), roleIds },
          });
          await loadPageData('users');
          showTokenModal(
            t('inviteCreatedTitle'),
            t('inviteCreatedDesc', { username: result.user.username }),
            result.activationToken,
            `mfc-invite-${result.user.username}.txt`,
          );
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, t('colUsername')), userInput, h('div', { className: 'hint' }, t('inviteUsernameHint'))),
    checks.length
      ? h('div', { className: 'field' },
          h('label', null, t('inviteInitialRoles')),
          h('div', { className: 'perm-grid' }, ...checks.map((c) => h('label', { className: 'check-row' }, c.input, h('span', { className: 'check-title' }, c.name)))),
        )
      : h('div', { className: 'notice' }, t('inviteRolesNotice')),
    errBox,
  );

  openModal({
    title: t('inviteModalTitle'),
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'invite-form', className: 'btn btn-primary' }, t('inviteCreateBtn')),
    ],
  });
}

function openAssignRolesModal(member) {
  const currentIds = new Set(member.roleLinks.map((l) => l.role.id));
  const checks = state.data.roles.map((r) => ({
    id: r.id,
    name: r.name,
    isSystem: r.isSystem,
    mfaRequired: r.mfaRequired,
    input: h('input', { type: 'checkbox', checked: currentIds.has(r.id) }),
  }));
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const form = h(
    'form',
    {
      id: 'assign-roles-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        try {
          await api(`/api/rbac/memberships/${member.id}/roles`, {
            method: 'PUT',
            body: { roleIds: checks.filter((c) => c.input.checked).map((c) => c.id) },
          });
          closeModal();
          showToast(t('rolesUpdatedOk'), 'ok');
          await loadPageData('users');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('p', { style: 'margin:0;' }, t('assignRolesDesc', { username: member.user.username })),
    h('div', { className: 'perm-grid' }, ...checks.map((c) =>
      h('label', { className: 'check-row' },
        c.input,
        h('div', null,
          h('div', { className: 'check-title' }, c.name),
          (c.isSystem || c.mfaRequired) ? h('div', { className: 'check-desc' }, [c.isSystem ? t('assignSystemRole') : null, c.mfaRequired ? t('assignMfaRequired') : null].filter(Boolean).join(' · ')) : null,
        ),
      ),
    )),
    errBox,
  );
  openModal({
    title: t('assignRolesTitle'),
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'assign-roles-form', className: 'btn btn-primary' }, t('saveRolesBtn')),
    ],
  });
}

function openBranchScopeModal(member) {
  const modeSel = h(
    'select',
    { value: member.branchScopeMode || 'ALL' },
    h('option', { value: 'ALL', selected: (member.branchScopeMode || 'ALL') === 'ALL' }, t('branchScopeModeAll')),
    h('option', { value: 'RESTRICTED', selected: member.branchScopeMode === 'RESTRICTED' }, t('branchScopeModeRestricted')),
  );
  const selectedIds = new Set(member.branchIds || []);
  const branches = state.data.branches || [];
  const checks = branches.map((b) => ({
    id: b.id,
    label: `${b.code} — ${b.name}`,
    input: h('input', { type: 'checkbox', checked: selectedIds.has(b.id) }),
  }));
  const branchBox = h(
    'div',
    { className: 'field', style: modeSel.value === 'RESTRICTED' ? '' : 'display:none;' },
    h('label', null, t('branchScopeSelectLabel')),
    checks.length
      ? h('div', { className: 'perm-grid' }, ...checks.map((c) => h('label', { className: 'check-row' }, c.input, h('span', { className: 'check-title' }, c.label))))
      : h('div', { className: 'notice warn' }, t('branchScopeNoBranches')),
  );
  modeSel.addEventListener('change', () => {
    branchBox.style.display = modeSel.value === 'RESTRICTED' ? 'flex' : 'none';
  });

  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const form = h(
    'form',
    {
      id: 'branch-scope-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        const branchScopeMode = modeSel.value;
        const branchIds = branchScopeMode === 'RESTRICTED' ? checks.filter((c) => c.input.checked).map((c) => c.id) : [];
        try {
          await api(`/api/rbac/memberships/${member.id}/branches`, {
            method: 'PUT',
            body: { branchScopeMode, branchIds },
          });
          closeModal();
          showToast(t('branchScopeUpdatedOk'), 'ok');
          await loadPageData('users');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'notice' }, t('branchScopeAdminHint')),
    h('div', { className: 'field' }, h('label', null, t('branchScopeModeLabel')), modeSel),
    branchBox,
    errBox,
  );
  openModal({
    title: t('branchScopeModalTitle', { username: member.user.username }),
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'branch-scope-form', className: 'btn btn-primary' }, t('saveChanges')),
    ],
  });
}

function openRoleNameModal(existing = null) {
  const input = h('input', { type: 'text', required: true, maxlength: 120, placeholder: 'Finance Reviewer', value: existing?.name || '' });
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const form = h(
    'form',
    {
      id: 'role-name-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        try {
          await api(existing ? `/api/rbac/roles/${existing.id}` : '/api/rbac/roles', {
            method: existing ? 'PATCH' : 'POST',
            body: { name: input.value.trim() },
          });
          closeModal();
          showToast(t(existing ? 'roleRenamedOk' : 'roleCreatedOk'), 'ok');
          await loadPageData('users');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, t('roleNameLabel')), input),
    errBox,
  );
  openModal({
    title: existing ? t('roleRenameTitle') : t('roleCreateTitle'),
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'role-name-form', className: 'btn btn-primary' }, existing ? t('save') : t('roleCreateBtn')),
    ],
  });
}

const SENSITIVE_RBAC_PERMISSIONS = new Set([
  'users.manage',
  'roles.manage',
  'organization.manage',
  'finance.settings.manage',
  'ledger.accounts.manage',
  'ledger.periods.manage',
  'ledger.journals.approve',
  'ledger.journals.post',
  'ledger.journals.reverse',
  'audit.read',
]);

function openRolePermissionsSecurityDialog({ role, nextCodes, added, removed, touchedSensitive, memberCount }) {
  const passwordInput = h('input', {
    id: 'rbac-reauth-password',
    type: 'password',
    required: true,
    autocomplete: 'current-password',
    placeholder: t('rbacCurrentPasswordPlaceholder'),
  });
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const submitBtn = h('button', { type: 'submit', form: 'rbac-security-confirm-form', className: 'btn btn-primary' }, t('rbacVerifyAndSave'));

  const reasons = [];
  if (touchedSensitive.length) {
    reasons.push(t('rbacReasonElevated', { codes: touchedSensitive.join(', ') }));
  }
  if (memberCount > 0) {
    reasons.push(t('rbacReasonMembers', { count: memberCount }));
  }
  const joinWord = getLocale() === 'ar' ? ' و' : ' and ';
  const warningText = reasons.length
    ? t('rbacWarningWithReasons', { reasons: reasons.join(joinWord) })
    : t('rbacWarningGeneric');

  const form = h(
    'form',
    {
      id: 'rbac-security-confirm-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        const currentPassword = passwordInput.value;
        if (!currentPassword) {
          errBox.textContent = t('rbacPasswordRequiredErr');
          errBox.style.display = 'block';
          passwordInput.focus();
          return;
        }
        submitBtn.disabled = true;
        try {
          await api(`/api/rbac/roles/${role.id}/permissions`, {
            method: 'PUT',
            body: { permissionCodes: nextCodes, currentPassword },
          });
          passwordInput.value = '';
          closeModal();
          showToast(t('sensitivePermissionsUpdatedOk'), 'ok');
          await loadPageData('users');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
          passwordInput.select();
          passwordInput.focus();
        } finally {
          submitBtn.disabled = false;
        }
      },
    },
    h('div', { className: 'notice warn' }, warningText),
    (added.length || removed.length)
      ? h(
          'div',
          { className: 'perm-diff-box' },
          added.length
            ? h('div', { className: 'perm-diff-row' },
                h('div', { className: 'perm-diff-label grant' }, t('rbacGranting', { count: added.length })),
                h('div', { className: 'mono small' }, added.join(', ')),
              )
            : null,
          removed.length
            ? h('div', { className: 'perm-diff-row' },
                h('div', { className: 'perm-diff-label revoke' }, t('rbacRevoking', { count: removed.length })),
                h('div', { className: 'mono small' }, removed.join(', ')),
              )
            : null,
        )
      : null,
    h('div', { className: 'field' },
      h('label', { for: 'rbac-reauth-password' }, t('rbacCurrentPassword')),
      passwordInput,
      h('div', { className: 'hint' }, t('rbacDialogHint', { role: role.name })),
    ),
    errBox,
  );

  openModal({
    title: t('rbacConfirmTitle'),
    body: form,
    footer: [
      h('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => openRolePermissionsModal(role, nextCodes),
      }, t('rbacBackToMatrix')),
      submitBtn,
    ],
  });
  setTimeout(() => passwordInput.focus(), 40);
}

function openRolePermissionsModal(role, initialSelection = null) {
  const granted = new Set((role.permissions || []).map((p) => p.permission.code));
  const selected = initialSelection ? new Set(initialSelection) : granted;
  const memberCount = role._count?.memberships ?? 0;
  const grouped = new Map();
  for (const perm of state.data.permissions || []) {
    const mod = perm.module || 'other';
    if (!grouped.has(mod)) grouped.set(mod, []);
    grouped.get(mod).push(perm);
  }
  const boxes = [];
  const groupsEl = Array.from(grouped.entries()).map(([mod, list]) =>
    h('div', { className: 'perm-group' },
      h('h4', { className: 'perm-group-title' }, mod),
      h('div', { className: 'perm-grid' }, ...list.map((perm) => {
        const isSensitivePerm = SENSITIVE_RBAC_PERMISSIONS.has(perm.code);
        const input = h('input', { type: 'checkbox', checked: selected.has(perm.code), disabled: role.isSystem });
        boxes.push({ code: perm.code, input });
        return h('label', { className: 'check-row' },
          input,
          h('div', null,
            h('div', { className: 'check-title small' },
              h('span', { className: 'mono' }, perm.code),
              isSensitivePerm ? h('span', { className: 'state-warn' }, t('sensitiveBadge')) : null,
            ),
            h('div', { className: 'check-desc' }, perm.description),
          ),
        );
      })),
    ),
  );
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const form = h(
    'form',
    {
      id: 'role-perms-form',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        const nextCodes = boxes.filter((b) => b.input.checked).map((b) => b.code);
        const added = nextCodes.filter((code) => !granted.has(code));
        const removed = Array.from(granted).filter((code) => !nextCodes.includes(code));
        const touchedSensitive = [...added, ...removed].filter((code) => SENSITIVE_RBAC_PERMISSIONS.has(code));
        const isSensitive = touchedSensitive.length > 0 || (memberCount > 0 && (added.length > 0 || removed.length > 0));

        if (isSensitive) {
          openRolePermissionsSecurityDialog({ role, nextCodes, added, removed, touchedSensitive, memberCount });
          return;
        }

        try {
          await api(`/api/rbac/roles/${role.id}/permissions`, {
            method: 'PUT',
            body: { permissionCodes: nextCodes },
          });
          closeModal();
          showToast(t('permissionsUpdatedOk'), 'ok');
          await loadPageData('users');
        } catch (err) {
          if (err.status === 403 && /password re-verification/i.test(err.message)) {
            openRolePermissionsSecurityDialog({ role, nextCodes, added, removed, touchedSensitive, memberCount });
            return;
          }
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    role.isSystem ? h('div', { className: 'notice', style: 'margin-bottom:14px;' }, t('permsSystemReadonly')) : null,
    !role.isSystem ? h('div', { className: 'notice', style: 'margin-bottom:14px;' },
      memberCount > 0 ? t('permsMemberWarning', { count: memberCount }) : t('permsSensitiveNotice'),
    ) : null,
    ...groupsEl,
    errBox,
  );
  openModal({
    title: t('permsModalTitle', { role: role.name }),
    wide: true,
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, role.isSystem ? t('close') : t('cancel')),
      role.isSystem ? null : h('button', { type: 'submit', form: 'role-perms-form', className: 'btn btn-primary' }, t('savePermissionsBtn')),
    ],
  });
}

function renderUsersAndRoles() {
  const tab = state.usersTab;
  const canManageUsers = hasPerm('users.manage');
  const canManageRoles = hasPerm('roles.manage');
  let body;
  let primaryAction = null;

  if (tab === 'users') {
    if (canManageUsers) primaryAction = h('button', { type: 'button', className: 'btn btn-primary', onClick: openInviteModal }, t('inviteUser'));
    const resetUserPassword = (m) => confirmAction({
      title: t('pwdResetTitle'),
      message: t('pwdResetMsg', { username: m.user.username }),
      confirmLabel: t('pwdResetConfirm'),
      onConfirm: async () => {
        const res = await api('/api/accounts/password-resets', { method: 'POST', body: { membershipId: m.id } });
        showTokenModal(t('pwdResetModalTitle'), t('pwdResetModalDesc', { username: res.username }), res.resetToken);
      },
    });
    const toggleMemberStatus = (m) => confirmAction({
      title: m.isActive ? t('deactivateTitle') : t('activateTitle'),
      message: m.isActive ? t('deactivateMsg', { username: m.user.username }) : t('activateMsg', { username: m.user.username }),
      confirmLabel: m.isActive ? t('deactivateBtn') : t('activateBtn'),
      danger: m.isActive,
      onConfirm: async () => {
        await api(`/api/rbac/memberships/${m.id}/status`, { method: 'PATCH', body: { isActive: !m.isActive } });
        showToast(t('membershipUpdatedOk'), 'ok');
        await loadPageData('users');
      },
    });

    body = !hasPerm('users.read')
      ? h('div', { className: 'notice warn' }, t('usersMissingPerm'))
      : h('section', { className: 'panel' },
          state.data.users.length
            ? renderResponsiveData(
                h('table', { className: 'data' },
                  h('thead', null, h('tr', null, h('th', null, t('colUsername')), h('th', null, t('colAccountStatus')), h('th', null, t('colMfa')), h('th', null, t('colRoles')), h('th', null, t('colBranchScope')), h('th', { className: 'num' }, t('orgActions')))),
                  h('tbody', null, ...state.data.users.map((m) => {
                    const isSelf = m.user.id === state.session.user.id;
                    const isAdminMember = m.roleLinks.some((l) => l.role.isSystem && l.role.name === 'Administrator');
                    const roleNames = m.roleLinks.map((l) => l.role.name).join(', ') || t('none');
                    const scopeRestricted = m.branchScopeMode === 'RESTRICTED';
                    const scopeText = scopeRestricted ? t('branchScopeRestricted', { count: (m.branchIds || []).length }) : t('branchScopeAll');
                    return h('tr', null,
                      h('td', { className: 'strong' }, m.user.username, isSelf ? h('span', { className: 'meta-line' }, t('youSuffix')) : null),
                      h('td', null, h('span', { className: m.isActive && m.user.isActive ? 'state-ok' : 'state-muted' }, !m.user.isActive ? t('statusPending') : m.isActive ? t('orgActive') : t('statusDisabled'))),
                      h('td', null, h('span', { className: m.user.mfaEnabled ? 'state-ok' : 'state-muted' }, m.user.mfaEnabled ? t('mfaEnrolled') : t('mfaNotEnrolled'))),
                      h('td', null, roleNames),
                      h('td', null, h('span', { className: scopeRestricted ? 'state-warn' : 'state-muted' }, scopeText)),
                      h('td', { className: 'num nowrap' },
                        canManageRoles && !isSelf ? h('button', { type: 'button', className: 'btn-link', onClick: () => openAssignRolesModal(m) }, t('rolesBtn')) : null,
                        canManageRoles && !isSelf && !isAdminMember ? h('button', { type: 'button', className: 'btn-link', onClick: () => openBranchScopeModal(m) }, t('branchScopeBtn')) : null,
                        canManageUsers && m.isActive && m.user.isActive ? h('button', { type: 'button', className: 'btn-link', onClick: () => resetUserPassword(m) }, t('resetBtn')) : null,
                        canManageUsers && !isSelf ? h('button', { type: 'button', className: `btn-link ${m.isActive ? 'danger' : ''}`, onClick: () => toggleMemberStatus(m) }, m.isActive ? t('deactivateBtn') : t('activateBtn')) : null,
                      ),
                    );
                  })),
                ),
                state.data.users.map((m) => {
                  const isSelf = m.user.id === state.session.user.id;
                  const isAdminMember = m.roleLinks.some((l) => l.role.isSystem && l.role.name === 'Administrator');
                  const roleNames = m.roleLinks.map((l) => l.role.name).join(', ') || t('none');
                  const scopeRestricted = m.branchScopeMode === 'RESTRICTED';
                  const scopeText = scopeRestricted ? t('branchScopeRestricted', { count: (m.branchIds || []).length }) : t('branchScopeAll');
                  const statusLabel = !m.user.isActive ? t('statusPending') : m.isActive ? t('orgActive') : t('statusDisabled');
                  const actions = [
                    canManageRoles && !isSelf ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openAssignRolesModal(m) }, t('rolesBtn')) : null,
                    canManageRoles && !isSelf && !isAdminMember ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openBranchScopeModal(m) }, t('branchScopeBtn')) : null,
                    canManageUsers && m.isActive && m.user.isActive ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => resetUserPassword(m) }, t('resetPasswordBtn')) : null,
                    canManageUsers && !isSelf ? h('button', { type: 'button', className: `btn btn-sm ${m.isActive ? 'btn-danger' : 'btn-secondary'}`, onClick: () => toggleMemberStatus(m) }, m.isActive ? t('deactivateBtn') : t('activateBtn')) : null,
                  ].filter(Boolean);
                  return h('div', { className: 'mobile-item-card' },
                    h('div', { className: 'mobile-item-head' },
                      h('div', { className: 'mobile-item-title' }, m.user.username, isSelf ? t('youSuffix') : ''),
                      h('span', { className: m.isActive && m.user.isActive ? 'state-ok' : 'state-muted' }, statusLabel),
                    ),
                    h('div', { className: 'mobile-item-meta' },
                      `${t('mobileMfaRoles', { mfa: m.user.mfaEnabled ? t('mfaEnrolled') : t('mfaNotEnrolled'), roles: roleNames })} · ${scopeText}`,
                    ),
                    actions.length ? h('div', { className: 'mobile-item-actions' }, ...actions) : null,
                  );
                }),
              )
            : state.loading.users
              ? renderSkeleton(4)
              : h('div', { className: 'empty-state' }, h('strong', null, t('noUsersFound'))),
        );
  } else {
    if (canManageRoles) primaryAction = h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openRoleNameModal() }, t('newRole'));
    const deleteRole = (r) => confirmAction({
      title: t('roleDeleteTitle'),
      message: t('roleDeleteMsg', { name: r.name }),
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await api(`/api/rbac/roles/${r.id}`, { method: 'DELETE' });
        showToast(t('roleDeletedOk'), 'ok');
        await loadPageData('users');
      },
    });
    body = !hasPerm('roles.read')
      ? h('div', { className: 'notice warn' }, t('rolesMissingPerm'))
      : h('section', { className: 'panel' },
          state.data.roles.length
            ? renderResponsiveData(
                h('table', { className: 'data' },
                  h('thead', null, h('tr', null, h('th', null, t('colRole')), h('th', null, t('colType')), h('th', null, t('colMfaPolicy')), h('th', { className: 'num' }, t('colPermissions')), h('th', { className: 'num' }, t('orgMembers')), h('th', { className: 'num' }, t('orgActions')))),
                  h('tbody', null, ...state.data.roles.map((r) =>
                    h('tr', null,
                      h('td', { className: 'strong' }, r.name),
                      h('td', null, h('span', { className: 'state-muted' }, r.isSystem ? t('typeSystem') : t('typeCustom'))),
                      h('td', null, h('span', { className: r.mfaRequired ? 'state-ok' : 'state-muted' }, r.mfaRequired ? t('policyRequired') : t('policyOptional'))),
                      h('td', { className: 'num' }, r.permissions?.length ?? 0),
                      h('td', { className: 'num' }, r._count?.memberships ?? 0),
                      h('td', { className: 'num nowrap' },
                        h('button', { type: 'button', className: 'btn-link', onClick: () => openRolePermissionsModal(r) }, r.isSystem ? t('viewPermissions') : t('permissionsBtn')),
                        canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn-link', onClick: () => openRoleNameModal(r) }, t('renameBtn')) : null,
                        canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn-link danger', onClick: () => deleteRole(r) }, t('delete')) : null,
                      ),
                    ),
                  )),
                ),
                state.data.roles.map((r) => {
                  const actions = [
                    h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openRolePermissionsModal(r) }, r.isSystem ? t('viewPermissions') : t('permissionsBtn')),
                    canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openRoleNameModal(r) }, t('renameBtn')) : null,
                    canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => deleteRole(r) }, t('delete')) : null,
                  ].filter(Boolean);
                  return h('div', { className: 'mobile-item-card' },
                    h('div', { className: 'mobile-item-head' },
                      h('div', { className: 'mobile-item-title' }, r.name),
                      h('span', { className: 'state-muted' }, r.isSystem ? t('typeSystem') : t('typeCustom')),
                    ),
                    h('div', { className: 'mobile-item-meta tabular' },
                      t('roleMetaMobile', { policy: r.mfaRequired ? t('policyRequired') : t('policyOptional'), perms: r.permissions?.length ?? 0, members: r._count?.memberships ?? 0 }),
                    ),
                    h('div', { className: 'mobile-item-actions' }, ...actions),
                  );
                }),
              )
            : state.loading.users
              ? renderSkeleton(4)
              : h('div', { className: 'empty-state' }, h('strong', null, t('noRolesFound'))),
        );
  }

  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null,
        h('h1', null, t('usersTitle')),
        h('p', null, t('usersSubtitle')),
      ),
      primaryAction ? h('div', { className: 'actions-row' }, primaryAction) : null,
    ),
    h(
      'div',
      { className: 'segmented' },
      h('button', { type: 'button', className: `seg-btn ${tab === 'users' ? 'active' : ''}`, onClick: () => { state.usersTab = 'users'; render(); } }, t('usersTabUsers')),
      h('button', { type: 'button', className: `seg-btn ${tab === 'roles' ? 'active' : ''}`, onClick: () => { state.usersTab = 'roles'; render(); } }, t('usersTabRoles')),
    ),
    body,
  );
}

/* Security & MFA View */
function renderSecurity() {
  const mfa = state.data.mfaStatus;
  const sessions = state.data.sessions || [];
  const policy = state.data.mfaPolicy;

  const enrollErr = h('div', { className: 'notice error', style: 'display:none;' });
  let mfaSectionBody;

  if (state.recoveryCodes) {
    mfaSectionBody = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'notice warn' }, t('secRecoveryWarn')),
      h('div', { className: 'recovery-grid mono' }, ...state.recoveryCodes.map((c) => h('div', null, c))),
      h('div', { className: 'actions-row' },
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => copyText(state.recoveryCodes.join('\n'), t('recoveryCopied')) }, t('copyAll')),
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => downloadText('mfc-recovery-codes.txt', state.recoveryCodes.join('\n'), 'text/plain;charset=utf-8') }, t('download')),
        h('button', { type: 'button', className: 'btn btn-primary btn-sm', onClick: () => { state.recoveryCodes = null; render(); } }, t('savedRecoveryCodes')),
      ),
    );
  } else if (mfa?.enabled) {
    const regenPass = h('input', { type: 'password', required: true, placeholder: t('rbacCurrentPassword') });
    const regenCode = h('input', { type: 'text', required: true, placeholder: t('totpOrRecoveryPlaceholder') });
    mfaSectionBody = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'notice success' }, t('mfaEnabledNotice', { count: mfa.remainingRecoveryCodes })),
      h('form', {
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          enrollErr.style.display = 'none';
          const codeVal = regenCode.value.trim();
          const body = { password: regenPass.value };
          if (/^\d{6}$/.test(codeVal)) body.totpCode = codeVal; else body.recoveryCode = codeVal;
          try {
            const res = await api('/api/auth/mfa/recovery-codes/regenerate', { method: 'POST', body });
            state.recoveryCodes = res.recoveryCodes;
            await loadPageData('security');
          } catch (err) {
            enrollErr.textContent = err.message;
            enrollErr.style.display = 'block';
          }
        },
      },
        h('div', { className: 'form-grid-2' },
          h('div', { className: 'field' }, h('label', null, t('authPassword')), regenPass),
          h('div', { className: 'field' }, h('label', null, t('totpOrRecoveryLabel')), regenCode),
        ),
        enrollErr,
        h('div', { className: 'actions-row' },
          h('button', { type: 'submit', className: 'btn btn-secondary btn-sm' }, t('regenRecoveryBtn')),
          h('button', {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            onClick: async () => {
              enrollErr.style.display = 'none';
              const codeVal = regenCode.value.trim();
              if (!regenPass.value || !codeVal) {
                enrollErr.textContent = t('disableMfaEnterCreds');
                enrollErr.style.display = 'block';
                return;
              }
              confirmAction({
                title: t('disableMfaTitle'),
                message: t('disableMfaMsg'),
                confirmLabel: t('disableMfaBtn'),
                danger: true,
                onConfirm: async () => {
                  const body = { password: regenPass.value };
                  if (/^\d{6}$/.test(codeVal)) body.totpCode = codeVal; else body.recoveryCode = codeVal;
                  await api('/api/auth/mfa/disable', { method: 'POST', body });
                  showToast(t('mfaDisabledOk'), 'ok');
                  state.session = null;
                  syncSessionTiming(null);
                  render();
                },
              });
            },
          }, t('disableMfaBtn')),
        ),
      ),
    );
  } else if (state.mfaEnrollment) {
    const codeInput = h('input', { type: 'text', required: true, minlength: 6, maxlength: 6, placeholder: '123456', autocomplete: 'one-time-code' });
    mfaSectionBody = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'notice' }, t('mfaEnrollNotice')),
      h('div', { className: 'field' }, h('label', null, t('mfaSecretKey')), h('div', { className: 'secret-box mono' }, state.mfaEnrollment.secret)),
      h('div', { className: 'field' }, h('label', null, t('mfaProvisioningUri')), h('div', { className: 'secret-box small mono' }, state.mfaEnrollment.provisioningUri)),
      h('div', { className: 'actions-row' },
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => copyText(state.mfaEnrollment.secret, t('secretCopied')) }, t('copySecret')),
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => copyText(state.mfaEnrollment.provisioningUri, t('uriCopied')) }, t('copyUri')),
      ),
      h('form', {
        className: 'actions-row',
        style: 'align-items:flex-end;',
        onSubmit: async (e) => {
          e.preventDefault();
          enrollErr.style.display = 'none';
          try {
            const res = await api('/api/auth/mfa/enrollment/confirm', { method: 'POST', body: { code: codeInput.value.trim() } });
            state.mfaEnrollment = null;
            state.recoveryCodes = res.recoveryCodes;
            state.session = await api('/api/auth/me');
            syncSessionTiming(state.session?.session);
            await loadPageData('security');
            showToast(t('mfaEnabledOk'), 'ok');
          } catch (err) {
            enrollErr.textContent = err.message;
            enrollErr.style.display = 'block';
          }
        },
      },
        h('div', { className: 'field', style: 'flex:1 1 180px;max-width:240px;' }, h('label', null, t('mfa6DigitCode')), codeInput),
        h('button', { type: 'submit', className: 'btn btn-primary' }, t('confirmEnrollment')),
        h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { state.mfaEnrollment = null; render(); } }, t('cancel')),
      ),
      enrollErr,
    );
  } else {
    const startPass = h('input', { type: 'password', required: true, placeholder: t('rbacCurrentPasswordPlaceholder') });
    mfaSectionBody = h(
      'form',
      {
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          enrollErr.style.display = 'none';
          try {
            state.mfaEnrollment = await api('/api/auth/mfa/enrollment', { method: 'POST', body: { password: startPass.value } });
            render();
          } catch (err) {
            enrollErr.textContent = err.message;
            enrollErr.style.display = 'block';
          }
        },
      },
      h('p', { style: 'margin:0;' }, t('mfaNotEnabledPrompt')),
      h('div', { className: 'field', style: 'max-width:340px;' }, h('label', null, t('rbacCurrentPassword')), startPass),
      enrollErr,
      h('div', null, h('button', { type: 'submit', className: 'btn btn-primary' }, t('startMfaEnrollment'))),
    );
  }

  /* Change Password Form */
  const curPass = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const newPass = h('input', { type: 'password', required: true, minlength: 12, autocomplete: 'new-password' });
  const pwErr = h('div', { className: 'notice error', style: 'display:none;' });
  const pwPanel = h(
    'section',
    { className: 'panel' },
    h('div', { className: 'panel-header' }, h('h2', null, t('changePasswordTitle'))),
    h('div', { className: 'panel-body' },
      h('form', {
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          pwErr.style.display = 'none';
          try {
            await api('/api/accounts/me/password', { method: 'POST', body: { currentPassword: curPass.value, newPassword: newPass.value } });
            showToast(t('passwordChangedOk'), 'ok');
            state.session = null;
            syncSessionTiming(null);
            render();
          } catch (err) {
            pwErr.textContent = err.message;
            pwErr.style.display = 'block';
          }
        },
      },
        h('div', { className: 'field' }, h('label', null, t('rbacCurrentPassword')), curPass),
        h('div', { className: 'field' }, h('label', null, t('authNewPassword')), newPass, h('div', { className: 'hint' }, t('newPasswordHint'))),
        pwErr,
        h('div', null, h('button', { type: 'submit', className: 'btn btn-secondary' }, t('updatePasswordBtn'))),
      ),
    ),
  );

  /* MFA Policies (Admin only) */
  const policyPanel = policy ? h(
    'section',
    { className: 'panel' },
    h('div', { className: 'panel-header' }, h('h2', null, t('mfaPoliciesTitle'))),
    h('div', { className: 'quick-list' },
      h('div', { className: 'quick-row' },
        h('div', null,
          h('div', { className: 'quick-title' }, t('companyWideMfaTitle')),
          h('div', { className: 'quick-desc' }, t('companyWideMfaDesc')),
        ),
        h('button', {
          type: 'button',
          className: `btn btn-sm ${policy.companyRequired ? 'btn-danger' : 'btn-primary'}`,
          onClick: async () => {
            try {
              await api('/api/rbac/security/mfa/company-policy', { method: 'PATCH', body: { required: !policy.companyRequired } });
              showToast(t('companyPolicyUpdated'), 'ok');
              state.session = await api('/api/auth/me');
              syncSessionTiming(state.session?.session);
              await loadPageData('security');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        }, policy.companyRequired ? t('disableRequirementBtn') : t('requireMfaBtn')),
      ),
      ...policy.rolePolicies.map((rp) =>
        h('div', { className: 'quick-row' },
          h('div', null,
            h('div', { className: 'quick-title' }, t('rolePolicyTitle', { name: rp.name })),
            h('div', { className: 'quick-desc' }, rp.mfaRequired ? t('rolePolicyRequiredDesc') : t('rolePolicyOptionalDesc')),
          ),
          h('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: async () => {
              try {
                await api(`/api/rbac/security/mfa/roles/${rp.id}`, { method: 'PATCH', body: { required: !rp.mfaRequired } });
                showToast(t('rolePolicyUpdated', { name: rp.name }), 'ok');
                await loadPageData('security');
              } catch (err) {
                showToast(err.message, 'error');
              }
            },
          }, rp.mfaRequired ? t('setOptionalBtn') : t('setRequiredBtn')),
        ),
      ),
    ),
  ) : null;

  const revokeSession = async (sessionId) => {
    try {
      await api(`/api/auth/sessions/${sessionId}/revoke`, { method: 'POST' });
      showToast(t('sessionRevokedOk'), 'ok');
      await loadPageData('security');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return h(
    'div',
    { className: 'content' },
    h('div', { className: 'page-header' },
      h('div', null, h('h1', null, t('secTitle')), h('p', null, t('secSubtitle'))),
    ),
    h('section', { className: 'panel' },
      h('div', { className: 'panel-header' }, h('h2', null, t('secMfaPanel'))),
      state.loading.security && !mfa ? renderSkeleton(3) : h('div', { className: 'panel-body' }, mfaSectionBody),
    ),
    h('div', { className: 'grid-2' },
      pwPanel,
      h('section', { className: 'panel' },
        h('div', { className: 'panel-header' },
          h('div', null,
            h('h2', null, t('activeSessionsTitle')),
            state.sessionTiming ? h('div', { className: 'meta-line', style: 'margin-top:2px;' },
              t('idleWindowInfo', { mins: Math.round(state.sessionTiming.idleTimeoutSeconds / 60) }),
              h('span', { id: 'sec-session-countdown', className: 'mono tabular' }, fmtCountdown(Math.max(0, state.sessionTiming.expiresAtMs - (Date.now() + state.sessionTiming.clockOffsetMs)))),
            ) : null,
          ),
          h('div', { className: 'actions-row' },
            (state.sessionTiming && state.sessionTiming.maxExpiresAtMs - state.sessionTiming.expiresAtMs > 1000) ? h('button', {
              id: 'sec-extend-btn',
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: extendCurrentSession,
            }, t('extendToken')) : null,
            sessions.length > 1 ? h('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => confirmAction({
                title: t('revokeOthersTitle'),
                message: t('revokeOthersMsg'),
                confirmLabel: t('revokeOthersBtn'),
                onConfirm: async () => {
                  const res = await api('/api/auth/sessions/revoke-others', { method: 'POST' });
                  showToast(t('revokedCountOk', { count: res.revokedCount }), 'ok');
                  await loadPageData('security');
                },
              }),
            }, t('revokeOthersBtn')) : null,
          ),
        ),
        sessions.length
          ? renderResponsiveData(
              h('table', { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, t('colCreatedUtc')), h('th', null, t('colExpiresUtc')), h('th', { className: 'num' }, t('colSession')))),
                h('tbody', null, ...sessions.map((s) =>
                  h('tr', null,
                    h('td', { className: 'mono small' }, fmtDate(s.createdAt)),
                    h('td', { className: 'mono small muted' }, fmtDate(s.expiresAt)),
                    h('td', { className: 'num nowrap' },
                      s.isCurrent
                        ? h('span', { className: 'state-ok' }, t('sessionCurrent'))
                        : h('button', { type: 'button', className: 'btn-link danger', onClick: () => revokeSession(s.id) }, t('revokeBtn')),
                    ),
                  ),
                )),
              ),
              sessions.map((s) =>
                h('div', { className: 'mobile-item-card' },
                  h('div', { className: 'mobile-item-head' },
                    h('div', { className: 'mobile-item-title small' }, t('createdPrefix', { date: fmtDate(s.createdAt) })),
                    s.isCurrent ? h('span', { className: 'state-ok' }, t('sessionCurrent')) : h('span', { className: 'state-muted' }, t('sessionActive')),
                  ),
                  h('div', { className: 'mobile-item-meta small' }, t('expiresPrefix', { date: fmtDate(s.expiresAt) })),
                  !s.isCurrent ? h('div', { className: 'mobile-item-actions' },
                    h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => revokeSession(s.id) }, t('revokeSessionBtn')),
                  ) : null,
                ),
              ),
            )
          : state.loading.security
            ? renderSkeleton(3)
            : h('div', { className: 'empty-state' }, h('strong', null, t('noActiveSessions'))),
      ),
    ),
    policyPanel,
    renderLicensingPanel(),
  );
}

function openInstallLicenseModal() {
  const payloadInput = h('textarea', {
    rows: 6,
    required: true,
    className: 'mono small',
    placeholder: '{"licenseId":"...","installationId":"...","customerName":"...","edition":"ENTERPRISE","keyId":"k1","issuedAt":"...","expiresAt":"...","maxCompanies":10,"maxActiveUsers":200,"features":["ledger","reports"]}',
  });
  const sigInput = h('input', { type: 'text', required: true, className: 'mono small', placeholder: 'Base64 Ed25519 signature' });
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const form = h(
    'form',
    {
      id: 'install-license-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        try {
          await api('/api/licensing/license', {
            method: 'PUT',
            body: { payload: payloadInput.value.trim(), signature: sigInput.value.trim() },
          });
          closeModal();
          showToast(t('licInstalledOk'), 'ok');
          await loadPageData('security');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, t('licPayloadLabel')), payloadInput),
    h('div', { className: 'field' }, h('label', null, t('licSignatureLabel')), sigInput),
    errBox,
  );
  openModal({
    title: t('licModalTitle'),
    wide: true,
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'install-license-form', className: 'btn btn-primary' }, t('licInstallBtn')),
    ],
  });
}

function renderLicensingPanel() {
  const lic = state.data.licensing;
  if (!lic) return null;
  const canInstall = hasAnyPerm('organization.manage', 'roles.manage');
  const stateKey = `licState${lic.state}`;
  const stateLabel = t(stateKey);
  const stateClass = lic.state === 'ACTIVE' || lic.state === 'DEV_EVALUATION'
    ? 'state-ok'
    : (lic.state === 'GRACE_PERIOD' ? 'state-warn' : 'state-danger');

  return h(
    'section',
    { className: 'panel' },
    h('div', { className: 'panel-header' },
      h('div', null,
        h('h2', null, t('licTitle')),
        h('div', { className: 'meta-line', style: 'margin-top:2px;' }, t('licReadPreservedNote')),
      ),
      canInstall ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: openInstallLicenseModal }, t('licInstallBtn')) : null,
    ),
    h('div', { className: 'summary-kv-grid' },
      h('div', null,
        h('div', { className: 'summary-kv-label' }, t('licStateLabel')),
        h('div', { className: `summary-kv-val ${stateClass}` }, stateLabel),
      ),
      h('div', null,
        h('div', { className: 'summary-kv-label' }, t('licEditionLabel')),
        h('div', { className: 'summary-kv-val' }, lic.license?.edition || 'DEV_EVALUATION'),
      ),
      h('div', null,
        h('div', { className: 'summary-kv-label' }, t('licCompaniesUsage', { used: lic.usage?.companies ?? 0, max: lic.entitlements?.maxCompanies ?? 0 })),
        h('div', { className: 'summary-kv-val tabular' }, `${lic.usage?.companies ?? 0} / ${lic.entitlements?.maxCompanies ?? 0}`),
      ),
      h('div', null,
        h('div', { className: 'summary-kv-label' }, t('licUsersUsage', { used: lic.usage?.activeUsers ?? 0, max: lic.entitlements?.maxActiveUsers ?? 0 })),
        h('div', { className: 'summary-kv-val tabular' }, `${lic.usage?.activeUsers ?? 0} / ${lic.entitlements?.maxActiveUsers ?? 0}`),
      ),
    ),
    lic.license
      ? h('div', { className: 'panel-body' },
          h('div', { className: 'meta-line' },
            `${t('licCustomerLabel')}: ${lic.license.customerName} · ${t('licExpiresLabel')}: ${fmtDate(lic.license.expiresAt)} · ${t('licGraceLabel')}: ${fmtDate(lic.license.graceEndsAt)}`,
          ),
          lic.entitlements?.features?.length
            ? h('div', { className: 'meta-line mono small', style: 'margin-top:6px;' }, lic.entitlements.features.join(' · '))
            : null,
        )
      : h('div', { className: 'panel-body' }, h('div', { className: 'meta-line' }, t('licNoInstalled'))),
  );
}

/* Audit Log View */
function buildAuditExportUrl(format) {
  const qs = new URLSearchParams({ format });
  if (state.auditFilters.search) qs.set('search', state.auditFilters.search);
  if (state.auditFilters.action) qs.set('action', state.auditFilters.action);
  if (state.auditFilters.from) qs.set('from', new Date(state.auditFilters.from).toISOString());
  if (state.auditFilters.to) {
    const end = new Date(state.auditFilters.to);
    end.setHours(23, 59, 59, 999);
    qs.set('to', end.toISOString());
  }
  return `/api/accounts/audit-events/export?${qs.toString()}`;
}

function renderAudit() {
  if (!hasPerm('audit.read')) {
    return h('div', { className: 'content' }, h('div', { className: 'notice warn' }, t('auditMissingPerm')));
  }
  const f = state.auditFilters;
  const audit = state.data.audit || { items: [], total: 0, limit: 25, offset: 0, actions: [] };

  const searchIn = h('input', { type: 'search', placeholder: t('searchPlaceholder'), value: f.search });
  const actionSel = h('select', null,
    h('option', { value: '' }, t('allActions')),
    ...(audit.actions || []).map((act) => h('option', { value: act, selected: act === f.action }, act)),
  );
  const fromIn = h('input', { type: 'date', value: f.from });
  const toIn = h('input', { type: 'date', value: f.to });

  const inspectAudit = (row) => openModal({
    title: row.action,
    body: h('div', { className: 'form-stack' },
      h('div', { className: 'meta-line' }, `${fmtDate(row.createdAt)} UTC · ${t('actorInline', { name: row.actorUsername || t('systemActor') })}`),
      row.prevHash ? h('div', { className: 'field' }, h('label', null, t('auditPrevHashLabel')), h('div', { className: 'secret-box mono small' }, row.prevHash)) : null,
      row.eventHash ? h('div', { className: 'field' }, h('label', null, t('auditEventHashLabel')), h('div', { className: 'secret-box mono small' }, row.eventHash)) : null,
      h('pre', { className: 'secret-box mono', style: 'margin:0;white-space:pre-wrap;' }, JSON.stringify(row.metadata, null, 2)),
    ),
    footer: [h('button', { type: 'button', className: 'btn btn-primary', onClick: closeModal }, t('close'))],
  });

  const verify = state.data.auditVerification;
  const verifyBar = h('div', { className: 'audit-verify-bar' },
    h('div', { className: 'audit-verify-meta' },
      verify
        ? [
            h('span', { className: verify.verified ? 'state-ok' : 'state-danger' },
              verify.verified
                ? t('auditChainVerified', { chained: verify.chainedCount ?? 0 })
                : t('auditChainBroken', { count: verify.brokenLinks?.length ?? 0 }),
            ),
            verify.legacyUnchainedCount ? h('span', { className: 'meta-line' }, `· ${t('auditChainLegacy', { legacy: verify.legacyUnchainedCount })}`) : null,
            verify.headHash ? h('span', { className: 'meta-line mono small' }, `· ${t('auditHeadHashLabel', { hash: shortHash(verify.headHash) })}`) : null,
          ]
        : h('span', { className: 'meta-line' }, t('auditSubtitle')),
    ),
    h('button', {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      onClick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = t('auditVerifying');
        try {
          state.data.auditVerification = await api('/api/accounts/audit-events/verify');
          render();
          showToast(
            state.data.auditVerification.verified
              ? t('auditChainVerified', { chained: state.data.auditVerification.chainedCount ?? 0 })
              : t('auditChainBroken', { count: state.data.auditVerification.brokenLinks?.length ?? 0 }),
            state.data.auditVerification.verified ? 'ok' : 'error',
          );
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = t('auditVerifyBtn');
        }
      },
    }, t('auditVerifyBtn')),
  );

  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null, h('h1', null, t('auditTitle')), h('p', null, t('auditSubtitle'))),
      h('div', { className: 'actions-row' },
        h('a', { href: buildAuditExportUrl('csv'), className: 'btn btn-secondary' }, t('exportCsv')),
        h('a', { href: buildAuditExportUrl('json'), className: 'btn btn-secondary' }, t('exportJson')),
      ),
    ),
    h('section', { className: 'panel' },
      verifyBar,
      h('form', {
        className: 'filter-bar',
        onSubmit: (e) => {
          e.preventDefault();
          f.search = searchIn.value.trim();
          f.action = actionSel.value;
          f.from = fromIn.value;
          f.to = toIn.value;
          f.offset = 0;
          loadPageData('audit');
        },
      },
        h('div', { className: 'field' }, h('label', null, t('searchLabel')), searchIn),
        h('div', { className: 'field narrow' }, h('label', null, t('actionLabel')), actionSel),
        h('div', { className: 'filter-dates' },
          h('div', { className: 'field narrow' }, h('label', null, t('fromLabel')), fromIn),
          h('div', { className: 'field narrow' }, h('label', null, t('toLabel')), toIn),
        ),
        h('div', { className: 'actions-row' },
          h('button', { type: 'submit', className: 'btn btn-primary' }, t('filterBtn')),
          h('button', {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => {
              state.auditFilters = { search: '', action: '', from: '', to: '', offset: 0, limit: 25 };
              loadPageData('audit');
            },
          }, t('resetFiltersBtn')),
        ),
      ),
      audit.items.length
        ? renderResponsiveData(
            h('table', { className: 'data' },
              h('thead', null, h('tr', null, h('th', null, t('colTimestampUtc')), h('th', null, t('colAction')), h('th', null, t('colActor')), h('th', null, t('colTarget')), h('th', { className: 'num' }, t('colMetadata')))),
              h('tbody', null, ...audit.items.map((row) =>
                h('tr', null,
                  h('td', { className: 'mono small nowrap' }, fmtDate(row.createdAt)),
                  h('td', { className: 'mono small strong' }, row.action),
                  h('td', null, row.actorUsername || t('systemActor')),
                  h('td', null, row.targetUsername || '—'),
                  h('td', { className: 'num nowrap' }, h('button', { type: 'button', className: 'btn-link', onClick: () => inspectAudit(row) }, t('inspectBtn'))),
                ),
              )),
            ),
            audit.items.map((row) =>
              h('div', { className: 'mobile-item-card' },
                h('div', { className: 'mobile-item-head' },
                  h('div', { className: 'mobile-item-title mono small' }, row.action),
                  h('span', { className: 'meta-line mono nowrap' }, fmtDate(row.createdAt).slice(11)),
                ),
                h('div', { className: 'mobile-item-meta' },
                  `${t('actorInline', { name: row.actorUsername || t('systemActor') })} · ${t('targetInline', { name: row.targetUsername || '—' })} · ${fmtDate(row.createdAt).slice(0, 10)}`,
                ),
                h('div', { className: 'mobile-item-actions' },
                  h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => inspectAudit(row) }, t('inspectMetadataBtn')),
                ),
              ),
            ),
          )
        : state.loading.audit
          ? renderSkeleton(5)
          : h('div', { className: 'empty-state' }, h('strong', null, t('noMatchingAudit')), h('span', null, t('widenFilters'))),
      h('div', { className: 'pagination' },
        h('span', { className: 'tabular' }, audit.total ? t('showingRange', { from: audit.offset + 1, to: Math.min(audit.offset + audit.items.length, audit.total), total: audit.total }) : t('zeroEvents')),
        h('div', { className: 'actions-row' },
          h('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: audit.offset === 0,
            onClick: () => { f.offset = Math.max(0, f.offset - f.limit); loadPageData('audit'); },
          }, t('previous')),
          h('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: audit.offset + audit.items.length >= audit.total,
            onClick: () => { f.offset += f.limit; loadPageData('audit'); },
          }, t('next')),
        ),
      ),
    ),
  );
}

/* ==========================================================================
   Accounting & Double-Entry Ledger Workspace
   ========================================================================== */
function openAccountModal(existing = null) {
  const codeIn = h('input', { type: 'text', required: true, maxlength: 40, placeholder: '1010', value: existing?.code || '' });
  const nameIn = h('input', { type: 'text', required: true, maxlength: 200, placeholder: 'Cash and Cash Equivalents', value: existing?.name || '' });
  const types = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];
  const typeSel = h('select', null, ...types.map((tp) => h('option', { value: tp, selected: tp === (existing?.accountType || 'ASSET') }, t(`type${tp}`))));
  const balSel = h('select', null,
    h('option', { value: 'DEBIT', selected: (existing?.normalBalance || 'DEBIT') === 'DEBIT' }, t('balDEBIT')),
    h('option', { value: 'CREDIT', selected: existing?.normalBalance === 'CREDIT' }, t('balCREDIT')),
  );
  if (!existing) {
    typeSel.addEventListener('change', () => {
      balSel.value = (typeSel.value === 'ASSET' || typeSel.value === 'EXPENSE') ? 'DEBIT' : 'CREDIT';
    });
  }
  const parents = (state.data.accounts || []).filter((a) => !existing || a.id !== existing.id);
  const parentSel = h('select', null,
    h('option', { value: '' }, t('noParentAccount')),
    ...parents.map((a) => h('option', { value: a.id, selected: a.id === existing?.parentAccountId }, `${a.code} — ${a.name}`)),
  );
  const allowPostingIn = h('input', { type: 'checkbox', checked: existing ? existing.allowPosting : true });
  const activeIn = existing ? h('input', { type: 'checkbox', checked: existing.isActive }) : null;
  const descIn = h('textarea', { rows: 2, maxlength: 400, value: existing?.description || '' });
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });

  const form = h(
    'form',
    {
      id: 'account-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        const body = {
          code: codeIn.value.trim(),
          name: nameIn.value.trim(),
          accountType: typeSel.value,
          normalBalance: balSel.value,
          parentAccountId: parentSel.value || null,
          allowPosting: allowPostingIn.checked,
          description: descIn.value.trim() || null,
        };
        if (activeIn) body.isActive = activeIn.checked;
        try {
          await api(existing ? `/api/ledger/accounts/${existing.id}` : '/api/ledger/accounts', {
            method: existing ? 'PATCH' : 'POST',
            body,
          });
          closeModal();
          showToast(t('accountSavedOk'), 'ok');
          await loadPageData('ledger');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'form-grid-2' },
      h('div', { className: 'field' }, h('label', null, t('orgCode')), codeIn),
      h('div', { className: 'field' }, h('label', null, t('orgName')), nameIn),
    ),
    h('div', { className: 'form-grid-2' },
      h('div', { className: 'field' }, h('label', null, t('accountTypeLabel')), typeSel),
      h('div', { className: 'field' }, h('label', null, t('normalBalanceLabel')), balSel),
    ),
    h('div', { className: 'field' }, h('label', null, t('parentAccountLabel')), parentSel),
    h('label', { className: 'check-row' }, allowPostingIn, h('div', null, h('div', { className: 'check-title' }, t('allowPostingLabel')), h('div', { className: 'check-desc' }, t('allowPostingHint')))),
    activeIn ? h('label', { className: 'check-row' }, activeIn, h('span', { className: 'check-title' }, t('orgActive'))) : null,
    h('div', { className: 'field' }, h('label', null, t('accountDescLabel')), descIn),
    errBox,
  );
  openModal({
    title: existing ? t('editAccountTitle') : t('createAccountTitle'),
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'account-form', className: 'btn btn-primary' }, existing ? t('saveChanges') : t('save')),
    ],
  });
}

function openJournalBuilderModal(existing = null) {
  const decimals = getDecimalPlaces();
  const baseCurrency = state.data.financeSettings?.baseCurrency || 'USD';
  const postableAccounts = (state.data.accounts || []).filter((a) => a.isActive && a.allowPosting);
  const branches = state.data.branches || [];

  const today = new Date().toISOString().slice(0, 10);
  const dateIn = h('input', { type: 'date', required: true, value: existing?.entryDate || today });
  const currencyIn = h('input', { type: 'text', required: true, maxlength: 3, value: existing?.currencyCode || baseCurrency });
  const refIn = h('input', { type: 'text', maxlength: 120, value: existing?.reference || '' });
  const descIn = h('input', { type: 'text', required: true, maxlength: 400, value: existing?.description || '' });
  const branchSel = h('select', null,
    h('option', { value: '' }, t('noBranchAssigned')),
    ...branches.map((b) => h('option', { value: b.id, selected: b.id === existing?.branchId }, `${b.code} — ${b.name}`)),
  );

  const lineRows = (existing?.lines?.length ? existing.lines : [{}, {}]).map((line) => ({
    accountId: line.accountId || (postableAccounts[0]?.id || ''),
    branchId: line.branchId || '',
    description: line.description || '',
    debit: line.debitMinor ? minorToInput(line.debitMinor, decimals) : '0.00',
    credit: line.creditMinor ? minorToInput(line.creditMinor, decimals) : '0.00',
  }));

  const linesContainer = h('div', { className: 'journal-lines-box' });
  const totalsBar = h('div', { className: 'totals-bar' });
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });

  const updateTotals = () => {
    let sumDebit = 0;
    let sumCredit = 0;
    for (const row of lineRows) {
      const d = parseMajorToMinor(row.debit, decimals);
      const c = parseMajorToMinor(row.credit, decimals);
      if (Number.isFinite(d)) sumDebit += d;
      if (Number.isFinite(c)) sumCredit += c;
    }
    const diff = Math.abs(sumDebit - sumCredit);
    const isBalanced = sumDebit > 0 && sumDebit === sumCredit;
    totalsBar.replaceChildren(
      h('div', { className: 'totals-bar-metrics' },
        h('span', { className: 'mono' }, t('totalDebitLabel', { val: fmtMoney(sumDebit, decimals, currencyIn.value.trim().toUpperCase()) })),
        h('span', { className: 'mono' }, t('totalCreditLabel', { val: fmtMoney(sumCredit, decimals, currencyIn.value.trim().toUpperCase()) })),
      ),
      h('span', { className: isBalanced ? 'state-ok' : 'state-warn' },
        isBalanced ? t('journalBalancedOk') : (sumDebit === 0 && sumCredit === 0 ? t('journalZeroErr') : t('journalUnbalancedErr', { diff: fmtMoney(diff, decimals) })),
      ),
    );
  };

  const renderLines = () => {
    linesContainer.replaceChildren(
      ...lineRows.map((row, idx) => {
        const accSel = h('select', {
          required: true,
          onChange: (e) => { row.accountId = e.target.value; },
        },
          h('option', { value: '' }, t('selectAccountPlaceholder')),
          ...postableAccounts.map((a) => h('option', { value: a.id, selected: a.id === row.accountId }, `${a.code} — ${a.name}`)),
        );
        const lineBranchSel = h('select', {
          onChange: (e) => { row.branchId = e.target.value; },
        },
          h('option', { value: '' }, t('noBranchAssigned')),
          ...branches.map((b) => h('option', { value: b.id, selected: b.id === row.branchId }, `${b.code} — ${b.name}`)),
        );
        const memoIn = h('input', {
          type: 'text',
          maxlength: 300,
          value: row.description,
          placeholder: t('lineDescLabel'),
          onInput: (e) => { row.description = e.target.value; },
        });
        const debIn = h('input', {
          type: 'number',
          step: 'any',
          min: '0',
          className: 'mono',
          value: row.debit,
          onInput: (e) => {
            row.debit = e.target.value;
            if (Number(e.target.value) > 0) {
              row.credit = '0.00';
              credIn.value = '0.00';
            }
            updateTotals();
          },
        });
        const credIn = h('input', {
          type: 'number',
          step: 'any',
          min: '0',
          className: 'mono',
          value: row.credit,
          onInput: (e) => {
            row.credit = e.target.value;
            if (Number(e.target.value) > 0) {
              row.debit = '0.00';
              debIn.value = '0.00';
            }
            updateTotals();
          },
        });
        return h('div', { className: 'journal-line-card' },
          h('div', { className: 'journal-line-head' },
            h('span', null, t('lineNumberLabel', { num: idx + 1 })),
            lineRows.length > 2 ? h('button', {
              type: 'button',
              className: 'btn-link danger',
              onClick: () => { lineRows.splice(idx, 1); renderLines(); updateTotals(); },
            }, t('removeLineBtn')) : null,
          ),
          h('div', { className: 'form-grid-2' },
            h('div', { className: 'field' }, h('label', null, t('accountLabel')), accSel),
            h('div', { className: 'field' }, h('label', null, t('branchLabel')), lineBranchSel),
          ),
          h('div', { className: 'form-grid-2' },
            h('div', { className: 'field' }, h('label', null, t('debitAmountLabel')), debIn),
            h('div', { className: 'field' }, h('label', null, t('creditAmountLabel')), credIn),
          ),
          h('div', { className: 'field' }, h('label', null, t('lineDescLabel')), memoIn),
        );
      }),
    );
  };

  renderLines();
  updateTotals();
  currencyIn.addEventListener('input', updateTotals);

  const form = h(
    'form',
    {
      id: 'journal-builder-form',
      className: 'form-stack',
      onSubmit: async (e) => {
        e.preventDefault();
        errBox.style.display = 'none';
        if (lineRows.length < 2 || lineRows.some((r) => !r.accountId)) {
          errBox.textContent = t('journalMinLinesErr');
          errBox.style.display = 'block';
          return;
        }
        const lines = lineRows.map((r) => ({
          accountId: r.accountId,
          branchId: r.branchId || null,
          description: r.description.trim() || null,
          debitMinor: parseMajorToMinor(r.debit, decimals),
          creditMinor: parseMajorToMinor(r.credit, decimals),
        }));
        const sumD = lines.reduce((s, l) => s + (l.debitMinor || 0), 0);
        const sumC = lines.reduce((s, l) => s + (l.creditMinor || 0), 0);
        if (sumD <= 0 || sumD !== sumC) {
          errBox.textContent = sumD <= 0 ? t('journalZeroErr') : t('journalUnbalancedErr', { diff: fmtMoney(Math.abs(sumD - sumC), decimals) });
          errBox.style.display = 'block';
          return;
        }
        try {
          const payload = {
            entryDate: dateIn.value,
            currencyCode: currencyIn.value.trim().toUpperCase(),
            reference: refIn.value.trim() || null,
            description: descIn.value.trim(),
            branchId: branchSel.value || null,
            lines,
          };
          await api(existing ? `/api/ledger/journals/${existing.id}` : '/api/ledger/journals', {
            method: existing ? 'PATCH' : 'POST',
            body: payload,
          });
          closeModal();
          showToast(t('draftSavedOk'), 'ok');
          await loadPageData('ledger');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'form-grid-2' },
      h('div', { className: 'field' }, h('label', null, t('entryDateLabel')), dateIn),
      h('div', { className: 'field' }, h('label', null, t('currencyLabel')), currencyIn),
    ),
    h('div', { className: 'form-grid-2' },
      h('div', { className: 'field' }, h('label', null, t('referenceLabel')), refIn),
      h('div', { className: 'field' }, h('label', null, t('branchLabel')), branchSel),
    ),
    h('div', { className: 'field' }, h('label', null, t('colDescription')), descIn),
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;' },
      h('strong', null, t('journalLinesHeading')),
      h('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => {
          lineRows.push({ accountId: postableAccounts[0]?.id || '', branchId: '', description: '', debit: '0.00', credit: '0.00' });
          renderLines();
          updateTotals();
        },
      }, t('addLineBtn')),
    ),
    linesContainer,
    totalsBar,
    errBox,
  );
  openModal({
    title: existing ? t('editJournalTitle') : t('createJournalTitle'),
    wide: true,
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('cancel')),
      h('button', { type: 'submit', form: 'journal-builder-form', className: 'btn btn-primary' }, t('saveDraftBtn')),
    ],
  });
}

async function openJournalDetailModal(journalId) {
  try {
    const j = await api(`/api/ledger/journals/${journalId}`);
    const decimals = getDecimalPlaces();
    const isCreatorOrSubmitter = j.createdByUserId === state.session.user.id || j.submittedByUserId === state.session.user.id;
    const canCreate = hasPerm('ledger.journals.create');
    const canApprove = hasPerm('ledger.journals.approve');
    const canPost = hasPerm('ledger.journals.post');
    const canReverse = hasPerm('ledger.journals.reverse');
    const requireApproval = state.data.financeSettings?.requireJournalApproval !== false;

    const runWorkflow = async (path, body, okKey) => {
      try {
        await api(path, { method: 'POST', body });
        showToast(t(okKey), 'ok');
        await loadPageData('ledger');
        await openJournalDetailModal(journalId);
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    const promptReject = () => {
      const reasonIn = h('input', { type: 'text', required: true, maxlength: 400 });
      const errBox = h('div', { className: 'notice error', style: 'display:none;' });
      const form = h('form', {
        id: 'reject-journal-form',
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.style.display = 'none';
          try {
            await api(`/api/ledger/journals/${j.id}/reject`, { method: 'POST', body: { reason: reasonIn.value.trim() } });
            closeModal();
            showToast(t('journalRejectedOk'), 'ok');
            await loadPageData('ledger');
          } catch (err) {
            errBox.textContent = err.message;
            errBox.style.display = 'block';
          }
        },
      }, h('div', { className: 'field' }, h('label', null, t('rejectReasonLabel')), reasonIn), errBox);
      openModal({
        title: t('journalRejectBtn'),
        body: form,
        footer: [
          h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => openJournalDetailModal(j.id) }, t('back')),
          h('button', { type: 'submit', form: 'reject-journal-form', className: 'btn btn-danger' }, t('journalRejectBtn')),
        ],
      });
    };

    const promptReverse = () => {
      const rDateIn = h('input', { type: 'date', value: j.entryDate });
      const rReasonIn = h('input', { type: 'text', maxlength: 120 });
      const errBox = h('div', { className: 'notice error', style: 'display:none;' });
      const form = h('form', {
        id: 'reverse-journal-form',
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          errBox.style.display = 'none';
          try {
            await api(`/api/ledger/journals/${j.id}/reverse`, {
              method: 'POST',
              body: { entryDate: rDateIn.value || undefined, reason: rReasonIn.value.trim() || undefined },
            });
            closeModal();
            showToast(t('journalReversedOk'), 'ok');
            await loadPageData('ledger');
          } catch (err) {
            errBox.textContent = err.message;
            errBox.style.display = 'block';
          }
        },
      },
        h('div', { className: 'field' }, h('label', null, t('reverseDateLabel')), rDateIn),
        h('div', { className: 'field' }, h('label', null, t('reverseReasonLabel')), rReasonIn),
        errBox,
      );
      openModal({
        title: t('journalReverseBtn'),
        body: form,
        footer: [
          h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => openJournalDetailModal(j.id) }, t('back')),
          h('button', { type: 'submit', form: 'reverse-journal-form', className: 'btn btn-danger' }, t('journalReverseBtn')),
        ],
      });
    };

    const footerBtns = [];
    if (j.status === 'DRAFT' && canCreate) {
      footerBtns.push(h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => openJournalBuilderModal(j) }, t('edit')));
      footerBtns.push(h('button', { type: 'button', className: 'btn btn-primary', onClick: () => runWorkflow(`/api/ledger/journals/${j.id}/submit`, undefined, 'journalSubmittedOk') }, t('journalSubmitBtn')));
    }
    if (j.status === 'SUBMITTED' && canApprove) {
      footerBtns.push(h('button', { type: 'button', className: 'btn btn-danger', onClick: promptReject }, t('journalRejectBtn')));
      if (!isCreatorOrSubmitter) {
        footerBtns.push(h('button', { type: 'button', className: 'btn btn-primary', onClick: () => runWorkflow(`/api/ledger/journals/${j.id}/approve`, undefined, 'journalApprovedOk') }, t('journalApproveBtn')));
      }
    }
    if ((j.status === 'APPROVED' || (!requireApproval && (j.status === 'DRAFT' || j.status === 'SUBMITTED'))) && canPost) {
      footerBtns.push(h('button', { type: 'button', className: 'btn btn-primary', onClick: () => runWorkflow(`/api/ledger/journals/${j.id}/post`, undefined, 'journalPostedOk') }, t('journalPostBtn')));
    }
    if (j.status === 'POSTED' && canReverse) {
      footerBtns.push(h('button', { type: 'button', className: 'btn btn-danger', onClick: promptReverse }, t('journalReverseBtn')));
    }
    footerBtns.push(h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, t('close')));

    const totalDebit = (j.lines || []).reduce((s, l) => s + Number(l.debitMinor || 0), 0);
    const totalCredit = (j.lines || []).reduce((s, l) => s + Number(l.creditMinor || 0), 0);

    openModal({
      title: t('journalDetailTitle', { num: j.journalNumber || j.status }),
      wide: true,
      body: h('div', { className: 'form-stack' },
        h('div', { className: 'meta-line' }, `${j.entryDate} · ${j.currencyCode} · ${t(`status${j.status}`)}${j.reference ? ` · ${j.reference}` : ''}`),
        h('div', null, j.description),
        j.rejectionReason ? h('div', { className: 'notice warn' }, `${t('rejectReasonLabel')}: ${j.rejectionReason}`) : null,
        j.status === 'SUBMITTED' && canApprove && isCreatorOrSubmitter ? h('div', { className: 'notice warn' }, t('sodCreatorNotice')) : null,
        h('div', { className: 'desktop-table-wrap', style: 'display:block;' },
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, t('accountLabel')), h('th', null, t('lineDescLabel')), h('th', { className: 'num' }, t('debitAmountLabel')), h('th', { className: 'num' }, t('creditAmountLabel')))),
            h('tbody', null,
              ...(j.lines || []).map((l) => h('tr', null,
                h('td', { className: 'strong' }, h('span', { className: 'mono' }, l.accountCode || ''), ` ${l.accountName || l.accountId}`),
                h('td', null, l.description || '—'),
                h('td', { className: 'num mono' }, l.debitMinor ? fmtMoney(l.debitMinor, decimals) : '—'),
                h('td', { className: 'num mono' }, l.creditMinor ? fmtMoney(l.creditMinor, decimals) : '—'),
              )),
              h('tr', null,
                h('td', { className: 'strong', colspan: '2' }, t('grandTotalLabel')),
                h('td', { className: 'num mono strong' }, fmtMoney(totalDebit, decimals, j.currencyCode)),
                h('td', { className: 'num mono strong' }, fmtMoney(totalCredit, decimals, j.currencyCode)),
              ),
            ),
          ),
        ),
      ),
      footer: footerBtns,
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderLedger() {
  const tab = state.ledgerTab;
  const decimals = getDecimalPlaces();
  const baseCurrency = state.data.financeSettings?.baseCurrency || 'USD';
  let body;
  let headerActions = [];

  if (tab === 'accounts') {
    if (!hasPerm('ledger.accounts.read')) {
      body = h('div', { className: 'notice warn' }, t('ledgerNoAccountsPerm'));
    } else {
      const canManage = hasPerm('ledger.accounts.manage');
      if (canManage) {
        headerActions.push(h('button', {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: async () => {
            try {
              const res = await api('/api/ledger/accounts/seed-starter', { method: 'POST' });
              showToast(t('seededStarterOk', { created: res.createdCount ?? 0 }), 'ok');
              await loadPageData('ledger');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        }, t('seedStarterBtn')));
        headerActions.push(h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openAccountModal() }, t('newAccountBtn')));
      }
      const searchIn = h('input', { type: 'search', placeholder: t('searchPlaceholder'), value: state.accountFilters.search });
      const typeSel = h('select', null,
        h('option', { value: '' }, t('allTypes')),
        ...['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((tp) => h('option', { value: tp, selected: tp === state.accountFilters.accountType }, t(`type${tp}`))),
      );
      const deleteAcc = (acc) => confirmAction({
        title: t('accountDeleteTitle'),
        message: t('accountDeleteMsg', { code: acc.code, name: acc.name }),
        confirmLabel: t('delete'),
        danger: true,
        onConfirm: async () => {
          await api(`/api/ledger/accounts/${acc.id}`, { method: 'DELETE' });
          showToast(t('accountDeletedOk'), 'ok');
          await loadPageData('ledger');
        },
      });
      const accounts = state.data.accounts || [];
      body = h('section', { className: 'panel' },
        h('form', {
          className: 'filter-bar',
          onSubmit: (e) => {
            e.preventDefault();
            state.accountFilters.search = searchIn.value.trim();
            state.accountFilters.accountType = typeSel.value;
            loadPageData('ledger');
          },
        },
          h('div', { className: 'field' }, h('label', null, t('searchLabel')), searchIn),
          h('div', { className: 'field narrow' }, h('label', null, t('colTypeLabel')), typeSel),
          h('div', { className: 'actions-row' },
            h('button', { type: 'submit', className: 'btn btn-primary' }, t('filterBtn')),
            h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { state.accountFilters = { accountType: '', search: '' }; loadPageData('ledger'); } }, t('resetFiltersBtn')),
          ),
        ),
        accounts.length
          ? renderResponsiveData(
              h('table', { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, t('orgCode')), h('th', null, t('orgName')), h('th', null, t('colTypeLabel')), h('th', null, t('colNormalBalance')), h('th', null, t('colPosting')), h('th', null, t('orgStatus')), canManage ? h('th', { className: 'num' }, t('orgActions')) : null)),
                h('tbody', null, ...accounts.map((a) => h('tr', null,
                  h('td', { className: 'mono strong' }, a.code),
                  h('td', null, a.name),
                  h('td', null, t(`type${a.accountType}`)),
                  h('td', null, t(`bal${a.normalBalance}`)),
                  h('td', null, h('span', { className: a.allowPosting ? 'state-ok' : 'state-muted' }, a.allowPosting ? t('postingAllowed') : t('postingHeaderOnly'))),
                  h('td', null, h('span', { className: a.isActive ? 'state-ok' : 'state-muted' }, a.isActive ? t('orgActive') : t('orgInactive'))),
                  canManage ? h('td', { className: 'num nowrap' },
                    h('button', { type: 'button', className: 'btn-link', onClick: () => openAccountModal(a) }, t('edit')),
                    h('button', { type: 'button', className: 'btn-link danger', onClick: () => deleteAcc(a) }, t('delete')),
                  ) : null,
                ))),
              ),
              accounts.map((a) => h('div', { className: 'mobile-item-card' },
                h('div', { className: 'mobile-item-head' },
                  h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, a.code), ` · ${a.name}`),
                  h('span', { className: a.isActive ? 'state-ok' : 'state-muted' }, a.isActive ? t('orgActive') : t('orgInactive')),
                ),
                h('div', { className: 'mobile-item-meta' }, `${t(`type${a.accountType}`)} · ${t(`bal${a.normalBalance}`)} · ${a.allowPosting ? t('postingAllowed') : t('postingHeaderOnly')}`),
                canManage ? h('div', { className: 'mobile-item-actions' },
                  h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openAccountModal(a) }, t('edit')),
                  h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => deleteAcc(a) }, t('delete')),
                ) : null,
              )),
            )
          : state.loading.ledger
            ? renderSkeleton(4)
            : h('div', { className: 'empty-state' }, h('strong', null, t('noAccountsYet')), h('span', null, t('noAccountsDesc'))),
      );
    }
  } else if (tab === 'journals') {
    if (!hasPerm('ledger.journals.read')) {
      body = h('div', { className: 'notice warn' }, t('ledgerNoJournalsPerm'));
    } else {
      const canCreate = hasPerm('ledger.journals.create');
      if (canCreate) {
        headerActions.push(h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openJournalBuilderModal() }, t('newJournalBtn')));
      }
      const jf = state.journalFilters;
      const journals = state.data.journals || { items: [], total: 0, limit: 25, offset: 0 };
      const jSearchIn = h('input', { type: 'search', placeholder: t('searchPlaceholder'), value: jf.search });
      const jStatusSel = h('select', null,
        h('option', { value: '' }, t('allStatuses')),
        ...['DRAFT', 'SUBMITTED', 'APPROVED', 'POSTED', 'REVERSED'].map((st) => h('option', { value: st, selected: st === jf.status }, t(`status${st}`))),
      );
      const jBranchSel = h('select', null,
        h('option', { value: '' }, t('allBranches')),
        ...(state.data.branches || []).map((b) => h('option', { value: b.id, selected: b.id === jf.branchId }, `${b.code} — ${b.name}`)),
      );
      const statusClass = (st) => st === 'POSTED' || st === 'APPROVED' ? 'state-ok' : (st === 'SUBMITTED' ? 'state-warn' : 'state-muted');
      const deleteDraft = (j) => confirmAction({
        title: t('journalDeleteTitle'),
        message: t('journalDeleteMsg', { desc: j.description }),
        confirmLabel: t('delete'),
        danger: true,
        onConfirm: async () => {
          await api(`/api/ledger/journals/${j.id}`, { method: 'DELETE' });
          showToast(t('journalDeletedOk'), 'ok');
          await loadPageData('ledger');
        },
      });

      body = h('section', { className: 'panel' },
        h('form', {
          className: 'filter-bar',
          onSubmit: (e) => {
            e.preventDefault();
            jf.search = jSearchIn.value.trim();
            jf.status = jStatusSel.value;
            jf.branchId = jBranchSel.value;
            jf.offset = 0;
            loadPageData('ledger');
          },
        },
          h('div', { className: 'field' }, h('label', null, t('searchLabel')), jSearchIn),
          h('div', { className: 'field narrow' }, h('label', null, t('orgStatus')), jStatusSel),
          (state.data.branches || []).length ? h('div', { className: 'field narrow' }, h('label', null, t('branchLabel')), jBranchSel) : null,
          h('div', { className: 'actions-row' },
            h('button', { type: 'submit', className: 'btn btn-primary' }, t('filterBtn')),
            h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { state.journalFilters = { status: '', branchId: '', fromDate: '', toDate: '', search: '', offset: 0, limit: 25 }; loadPageData('ledger'); } }, t('resetFiltersBtn')),
          ),
        ),
        journals.items.length
          ? renderResponsiveData(
              h('table', { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, t('colJournalNumber')), h('th', null, t('colEntryDate')), h('th', null, t('colDescription')), h('th', null, t('orgStatus')), h('th', { className: 'num' }, t('colDebit')), h('th', { className: 'num' }, t('orgActions')))),
                h('tbody', null, ...journals.items.map((j) => h('tr', null,
                  h('td', { className: 'mono strong nowrap' }, j.journalNumber || '—'),
                  h('td', { className: 'mono small nowrap' }, j.entryDate),
                  h('td', null, j.description),
                  h('td', null, h('span', { className: statusClass(j.status) }, t(`status${j.status}`))),
                  h('td', { className: 'num mono' }, fmtMoney(j.totalDebitMinor ?? 0, decimals, j.currencyCode)),
                  h('td', { className: 'num nowrap' },
                    h('button', { type: 'button', className: 'btn-link', onClick: () => openJournalDetailModal(j.id) }, t('open')),
                    canCreate && j.status === 'DRAFT' ? h('button', { type: 'button', className: 'btn-link danger', onClick: () => deleteDraft(j) }, t('delete')) : null,
                  ),
                ))),
              ),
              journals.items.map((j) => h('div', { className: 'mobile-item-card' },
                h('div', { className: 'mobile-item-head' },
                  h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, j.journalNumber || t('statusDRAFT')), ` · ${j.entryDate}`),
                  h('span', { className: statusClass(j.status) }, t(`status${j.status}`)),
                ),
                h('div', { className: 'mobile-item-meta' }, `${j.description} · ${fmtMoney(j.totalDebitMinor ?? 0, decimals, j.currencyCode)}`),
                h('div', { className: 'mobile-item-actions' },
                  h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openJournalDetailModal(j.id) }, t('open')),
                  canCreate && j.status === 'DRAFT' ? h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => deleteDraft(j) }, t('delete')) : null,
                ),
              )),
            )
          : state.loading.ledger
            ? renderSkeleton(4)
            : h('div', { className: 'empty-state' }, h('strong', null, t('noJournalsYet')), h('span', null, t('noJournalsDesc'))),
        h('div', { className: 'pagination' },
          h('span', { className: 'tabular' }, journals.total ? t('showingRange', { from: journals.offset + 1, to: Math.min(journals.offset + journals.items.length, journals.total), total: journals.total }) : t('zeroEvents')),
          h('div', { className: 'actions-row' },
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', disabled: journals.offset === 0, onClick: () => { jf.offset = Math.max(0, jf.offset - jf.limit); loadPageData('ledger'); } }, t('previous')),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', disabled: journals.offset + journals.items.length >= journals.total, onClick: () => { jf.offset += jf.limit; loadPageData('ledger'); } }, t('next')),
          ),
        ),
      );
    }
  } else if (tab === 'reports') {
    if (!hasPerm('ledger.reports.read')) {
      body = h('div', { className: 'notice warn' }, t('ledgerNoReportsPerm'));
    } else {
      const rf = state.reportFilters;
      const modeSel = h('select', null,
        h('option', { value: 'trial-balance', selected: rf.mode === 'trial-balance' }, t('reportTrialBalance')),
        h('option', { value: 'statements', selected: rf.mode === 'statements' }, t('reportStatements')),
        h('option', { value: 'account-ledger', selected: rf.mode === 'account-ledger' }, t('reportAccountLedger')),
      );
      const rFromIn = h('input', { type: 'date', value: rf.fromDate });
      const rToIn = h('input', { type: 'date', value: rf.toDate });
      const rBranchSel = h('select', null,
        h('option', { value: '' }, t('allBranches')),
        ...(state.data.branches || []).map((b) => h('option', { value: b.id, selected: b.id === rf.branchId }, `${b.code} — ${b.name}`)),
      );
      const accOptions = (state.data.accounts || []).filter((a) => a.allowPosting);
      if (!rf.accountId && accOptions.length) rf.accountId = accOptions[0].id;
      const rAccSel = h('select', { style: rf.mode === 'account-ledger' ? '' : 'display:none;' },
        ...accOptions.map((a) => h('option', { value: a.id, selected: a.id === rf.accountId }, `${a.code} — ${a.name}`)),
      );
      const accWrap = h('div', { className: 'field narrow', style: rf.mode === 'account-ledger' ? '' : 'display:none;' }, h('label', null, t('accountLabel')), rAccSel);
      modeSel.addEventListener('change', () => {
        rf.mode = modeSel.value;
        accWrap.style.display = rf.mode === 'account-ledger' ? 'flex' : 'none';
        rAccSel.style.display = rf.mode === 'account-ledger' ? 'block' : 'none';
      });

      let reportOutput;
      if (rf.mode === 'trial-balance') {
        const tb = state.data.trialBalance;
        const rows = tb?.accounts || [];
        reportOutput = tb
          ? (rows.length
              ? renderResponsiveData(
                  h('table', { className: 'data' },
                    h('thead', null, h('tr', null, h('th', null, t('orgCode')), h('th', null, t('orgName')), h('th', { className: 'num' }, t('colDebit')), h('th', { className: 'num' }, t('colCredit')), h('th', { className: 'num' }, t('colSignedBalance')))),
                    h('tbody', null,
                      ...rows.map((r) => h('tr', null,
                        h('td', { className: 'mono strong' }, r.code),
                        h('td', null, r.name),
                        h('td', { className: 'num mono' }, fmtMoney(r.debitMinor, tb.decimalPlaces)),
                        h('td', { className: 'num mono' }, fmtMoney(r.creditMinor, tb.decimalPlaces)),
                        h('td', { className: 'num mono strong' }, fmtMoney(r.signedBalanceMinor, tb.decimalPlaces)),
                      )),
                      h('tr', null,
                        h('td', { className: 'strong', colspan: '2' }, t('grandTotalLabel')),
                        h('td', { className: 'num mono strong' }, fmtMoney(tb.totalDebitMinor, tb.decimalPlaces, tb.currencyCode)),
                        h('td', { className: 'num mono strong' }, fmtMoney(tb.totalCreditMinor, tb.decimalPlaces, tb.currencyCode)),
                        h('td', { className: 'num' }, h('span', { className: tb.balanced ? 'state-ok' : 'state-danger' }, tb.balanced ? t('journalBalancedOk') : '—')),
                      ),
                    ),
                  ),
                  rows.map((r) => h('div', { className: 'mobile-item-card' },
                    h('div', { className: 'mobile-item-head' },
                      h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, r.code), ` · ${r.name}`),
                      h('span', { className: 'mono strong tabular' }, fmtMoney(r.signedBalanceMinor, tb.decimalPlaces, tb.currencyCode)),
                    ),
                    h('div', { className: 'mobile-item-meta mono' }, `${t('colDebit')}: ${fmtMoney(r.debitMinor, tb.decimalPlaces)} · ${t('colCredit')}: ${fmtMoney(r.creditMinor, tb.decimalPlaces)}`),
                  )),
                )
              : h('div', { className: 'empty-state' }, h('span', null, t('noReportActivity'))))
          : renderSkeleton(4);
      } else if (rf.mode === 'statements') {
        const fs = state.data.financialStatements;
        if (!fs) {
          reportOutput = renderSkeleton(4);
        } else {
          const is = fs.incomeStatement;
          const bs = fs.balanceSheet;
          const renderStmtBlock = (title, items, totalMinor) => [
            h('div', { className: 'report-block-head' },
              h('span', null, title),
              h('span', { className: 'mono tabular' }, fmtMoney(totalMinor, fs.decimalPlaces, fs.currencyCode)),
            ),
            items.length
              ? h('table', { className: 'data' },
                  h('tbody', null, ...items.map((r) => h('tr', null,
                    h('td', { className: 'mono strong', style: 'width:110px;' }, r.code),
                    h('td', null, r.name),
                    h('td', { className: 'num mono' }, fmtMoney(r.signedBalanceMinor, fs.decimalPlaces)),
                  ))),
                )
              : h('div', { className: 'panel-body' }, h('span', { className: 'meta-line' }, t('noReportActivity'))),
          ];
          reportOutput = h('div', null,
            h('div', { className: 'summary-kv-grid' },
              h('div', null, h('div', { className: 'summary-kv-label' }, t('revenueSection')), h('div', { className: 'summary-kv-val' }, fmtMoney(is.totalRevenueMinor, fs.decimalPlaces, fs.currencyCode))),
              h('div', null, h('div', { className: 'summary-kv-label' }, t('expensesSection')), h('div', { className: 'summary-kv-val' }, fmtMoney(is.totalExpenseMinor, fs.decimalPlaces, fs.currencyCode))),
              h('div', null, h('div', { className: 'summary-kv-label' }, t('netIncomeLabel')), h('div', { className: `summary-kv-val ${is.netIncomeMinor >= 0 ? 'state-ok' : 'state-danger'}` }, fmtMoney(is.netIncomeMinor, fs.decimalPlaces, fs.currencyCode))),
              h('div', null, h('div', { className: 'summary-kv-label' }, t('totalAssetsLabel')), h('div', { className: 'summary-kv-val' }, fmtMoney(bs.totalAssetsMinor, fs.decimalPlaces, fs.currencyCode))),
            ),
            ...renderStmtBlock(t('revenueSection'), is.revenue || [], is.totalRevenueMinor),
            ...renderStmtBlock(t('expensesSection'), is.expenses || [], is.totalExpenseMinor),
            ...renderStmtBlock(t('assetsSection'), bs.assets || [], bs.totalAssetsMinor),
            ...renderStmtBlock(t('liabilitiesSection'), bs.liabilities || [], bs.totalLiabilitiesMinor),
            ...renderStmtBlock(t('equitySection'), bs.equity || [], bs.totalEquityMinor),
          );
        }
      } else {
        const al = state.data.accountLedger;
        if (!al) {
          reportOutput = renderSkeleton(4);
        } else {
          const moves = al.movements || [];
          reportOutput = h('div', null,
            h('div', { className: 'summary-kv-grid' },
              h('div', null, h('div', { className: 'summary-kv-label' }, t('accountLabel')), h('div', { className: 'summary-kv-val' }, `${al.account.code} — ${al.account.name}`)),
              h('div', null, h('div', { className: 'summary-kv-label' }, t('openingBalanceLabel')), h('div', { className: 'summary-kv-val mono' }, fmtMoney(al.openingBalanceMinor, al.decimalPlaces, al.currencyCode))),
              h('div', null, h('div', { className: 'summary-kv-label' }, t('closingBalanceLabel')), h('div', { className: 'summary-kv-val mono' }, fmtMoney(al.closingBalanceMinor, al.decimalPlaces, al.currencyCode))),
            ),
            moves.length
              ? renderResponsiveData(
                  h('table', { className: 'data' },
                    h('thead', null, h('tr', null, h('th', null, t('colEntryDate')), h('th', null, t('colJournalNumber')), h('th', null, t('colDescription')), h('th', { className: 'num' }, t('colDebit')), h('th', { className: 'num' }, t('colCredit')), h('th', { className: 'num' }, t('runningBalanceCol')))),
                    h('tbody', null, ...moves.map((m) => h('tr', null,
                      h('td', { className: 'mono small nowrap' }, m.entryDate),
                      h('td', { className: 'mono strong nowrap' }, m.journalNumber),
                      h('td', null, m.lineDescription || m.entryDescription),
                      h('td', { className: 'num mono' }, m.debitMinor ? fmtMoney(m.debitMinor, al.decimalPlaces) : '—'),
                      h('td', { className: 'num mono' }, m.creditMinor ? fmtMoney(m.creditMinor, al.decimalPlaces) : '—'),
                      h('td', { className: 'num mono strong' }, fmtMoney(m.runningBalanceMinor, al.decimalPlaces)),
                    ))),
                  ),
                  moves.map((m) => h('div', { className: 'mobile-item-card' },
                    h('div', { className: 'mobile-item-head' },
                      h('div', { className: 'mobile-item-title mono' }, `${m.journalNumber} · ${m.entryDate}`),
                      h('span', { className: 'mono strong' }, fmtMoney(m.runningBalanceMinor, al.decimalPlaces, al.currencyCode)),
                    ),
                    h('div', { className: 'mobile-item-meta' }, m.lineDescription || m.entryDescription),
                  )),
                )
              : h('div', { className: 'empty-state' }, h('span', null, t('noReportActivity'))),
          );
        }
      }

      body = h('section', { className: 'panel' },
        h('form', {
          className: 'filter-bar',
          onSubmit: (e) => {
            e.preventDefault();
            rf.mode = modeSel.value;
            rf.fromDate = rFromIn.value;
            rf.toDate = rToIn.value;
            rf.branchId = rBranchSel.value;
            rf.accountId = rAccSel.value;
            loadPageData('ledger');
          },
        },
          h('div', { className: 'field narrow' }, h('label', null, t('reportModeLabel')), modeSel),
          accWrap,
          (state.data.branches || []).length ? h('div', { className: 'field narrow' }, h('label', null, t('branchLabel')), rBranchSel) : null,
          h('div', { className: 'filter-dates' },
            h('div', { className: 'field narrow' }, h('label', null, t('fromLabel')), rFromIn),
            h('div', { className: 'field narrow' }, h('label', null, t('toLabel')), rToIn),
          ),
          h('div', { className: 'actions-row' }, h('button', { type: 'submit', className: 'btn btn-primary' }, t('runReportBtn'))),
        ),
        reportOutput,
      );
    }
  } else {
    const fs = state.data.financeSettings;
    const canManageSettings = hasPerm('finance.settings.manage');
    const canManagePeriods = hasPerm('ledger.periods.manage');
    if (!fs && !canManageSettings && !canManagePeriods) {
      body = h('div', { className: 'notice warn' }, t('ledgerNoSettingsPerm'));
    } else {
      const currIn = h('input', { type: 'text', maxlength: 3, required: true, disabled: !canManageSettings, value: fs?.baseCurrency || baseCurrency });
      const dpIn = h('input', { type: 'number', min: 0, max: 4, required: true, disabled: !canManageSettings, value: fs?.decimalPlaces ?? 2 });
      const fyStartIn = h('input', { type: 'number', min: 1, max: 12, required: true, disabled: !canManageSettings, value: fs?.fiscalYearStartMonth ?? 1 });
      const reqAppIn = h('input', { type: 'checkbox', disabled: !canManageSettings, checked: fs?.requireJournalApproval !== false });
      const setErr = h('div', { className: 'notice error', style: 'display:none;' });

      const settingsPanel = h('section', { className: 'panel' },
        h('div', { className: 'panel-header' },
          h('h2', null, t('financeSettingsTitle')),
          fs ? h('span', { className: 'meta-line mono' }, t('nextJournalNumLabel', { num: fs.nextJournalNumber ?? 1 })) : null,
        ),
        h('div', { className: 'panel-body' },
          h('form', {
            className: 'form-stack',
            onSubmit: async (e) => {
              e.preventDefault();
              setErr.style.display = 'none';
              try {
                await api('/api/finance/settings', {
                  method: 'PUT',
                  body: {
                    baseCurrency: currIn.value.trim().toUpperCase(),
                    decimalPlaces: Number(dpIn.value),
                    fiscalYearStartMonth: Number(fyStartIn.value),
                    requireJournalApproval: reqAppIn.checked,
                  },
                });
                showToast(t('settingsSavedOk'), 'ok');
                await loadPageData('ledger');
              } catch (err) {
                setErr.textContent = err.message;
                setErr.style.display = 'block';
              }
            },
          },
            h('div', { className: 'form-grid-2' },
              h('div', { className: 'field' }, h('label', null, t('baseCurrencyLabel')), currIn),
              h('div', { className: 'field' }, h('label', null, t('decimalPlacesLabel')), dpIn),
            ),
            h('div', { className: 'field', style: 'max-width:240px;' }, h('label', null, t('fyStartMonthLabel')), fyStartIn),
            h('label', { className: 'check-row' }, reqAppIn, h('span', { className: 'check-title' }, t('requireApprovalLabel'))),
            setErr,
            canManageSettings ? h('div', null, h('button', { type: 'submit', className: 'btn btn-primary' }, t('saveSettingsBtn'))) : null,
          ),
        ),
      );

      const fyIn = h('input', { type: 'number', min: 1900, max: 2200, style: 'width:105px;', value: state.periodsYear });
      const periods = state.data.periods || [];
      const transitionPeriod = async (p, action) => {
        const exec = async () => {
          await api(`/api/finance/periods/${p.id}/${action}`, { method: 'POST' });
          showToast(t('periodStatusUpdatedOk', { status: action.toUpperCase() }), 'ok');
          await loadPageData('ledger');
        };
        if (action === 'lock') {
          confirmAction({
            title: t('periodLockConfirmTitle'),
            message: t('periodLockConfirmMsg', { code: p.code }),
            confirmLabel: t('periodLockBtn'),
            danger: true,
            onConfirm: exec,
          });
        } else {
          try { await exec(); } catch (err) { showToast(err.message, 'error'); }
        }
      };

      const periodsPanel = h('section', { className: 'panel' },
        h('div', { className: 'panel-header' },
          h('h2', null, t('periodsTitle')),
          h('div', { className: 'actions-row' },
            fyIn,
            h('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => { state.periodsYear = Number(fyIn.value) || new Date().getUTCFullYear(); loadPageData('ledger'); },
            }, t('filterBtn')),
            canManagePeriods ? h('button', {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              onClick: async () => {
                const yr = Number(fyIn.value) || new Date().getUTCFullYear();
                state.periodsYear = yr;
                try {
                  await api('/api/finance/periods/generate', { method: 'POST', body: { fiscalYear: yr } });
                  showToast(t('periodsGeneratedOk', { year: yr }), 'ok');
                  await loadPageData('ledger');
                } catch (err) {
                  showToast(err.message, 'error');
                }
              },
            }, t('generatePeriodsBtn')) : null,
          ),
        ),
        periods.length
          ? renderResponsiveData(
              h('table', { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, t('colPeriodCode')), h('th', null, t('orgName')), h('th', null, t('colPeriodDates')), h('th', null, t('orgStatus')), canManagePeriods ? h('th', { className: 'num' }, t('orgActions')) : null)),
                h('tbody', null, ...periods.map((p) => h('tr', null,
                  h('td', { className: 'mono strong' }, p.code),
                  h('td', null, p.name),
                  h('td', { className: 'mono small nowrap' }, `${p.startDate} → ${p.endDate}`),
                  h('td', null, h('span', { className: p.status === 'OPEN' ? 'state-ok' : (p.status === 'CLOSED' ? 'state-warn' : 'state-muted') }, t(`period${p.status}`))),
                  canManagePeriods ? h('td', { className: 'num nowrap' },
                    p.status === 'OPEN' ? h('button', { type: 'button', className: 'btn-link', onClick: () => transitionPeriod(p, 'close') }, t('periodCloseBtn')) : null,
                    p.status === 'CLOSED' ? h('button', { type: 'button', className: 'btn-link', onClick: () => transitionPeriod(p, 'reopen') }, t('periodReopenBtn')) : null,
                    p.status !== 'LOCKED' ? h('button', { type: 'button', className: 'btn-link danger', onClick: () => transitionPeriod(p, 'lock') }, t('periodLockBtn')) : null,
                  ) : null,
                ))),
              ),
              periods.map((p) => h('div', { className: 'mobile-item-card' },
                h('div', { className: 'mobile-item-head' },
                  h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, p.code), ` · ${p.name}`),
                  h('span', { className: p.status === 'OPEN' ? 'state-ok' : 'state-muted' }, t(`period${p.status}`)),
                ),
                h('div', { className: 'mobile-item-meta mono small' }, `${p.startDate} → ${p.endDate}`),
                canManagePeriods && p.status !== 'LOCKED' ? h('div', { className: 'mobile-item-actions' },
                  p.status === 'OPEN' ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => transitionPeriod(p, 'close') }, t('periodCloseBtn')) : null,
                  p.status === 'CLOSED' ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => transitionPeriod(p, 'reopen') }, t('periodReopenBtn')) : null,
                  h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => transitionPeriod(p, 'lock') }, t('periodLockBtn')),
                ) : null,
              )),
            )
          : h('div', { className: 'empty-state' }, h('strong', null, t('noPeriodsYet')), h('span', null, t('noPeriodsDesc'))),
      );

      body = h('div', { className: 'form-stack' }, settingsPanel, periodsPanel);
    }
  }

  return h(
    'div',
    { className: 'content' },
    h('div', { className: 'page-header' },
      h('div', null,
        h('h1', null, t('ledgerTitle')),
        h('p', null, t('ledgerSubtitle', { company: state.session.company?.name || '' })),
      ),
      headerActions.length ? h('div', { className: 'actions-row' }, ...headerActions) : null,
    ),
    h('div', { className: 'segmented' },
      h('button', { type: 'button', className: `seg-btn ${tab === 'accounts' ? 'active' : ''}`, onClick: () => { state.ledgerTab = 'accounts'; render(); } }, t('ledgerTabAccounts')),
      h('button', { type: 'button', className: `seg-btn ${tab === 'journals' ? 'active' : ''}`, onClick: () => { state.ledgerTab = 'journals'; render(); } }, t('ledgerTabJournals')),
      h('button', { type: 'button', className: `seg-btn ${tab === 'reports' ? 'active' : ''}`, onClick: () => { state.ledgerTab = 'reports'; loadPageData('ledger'); } }, t('ledgerTabReports')),
      h('button', { type: 'button', className: `seg-btn ${tab === 'settings' ? 'active' : ''}`, onClick: () => { state.ledgerTab = 'settings'; render(); } }, t('ledgerTabSettings')),
    ),
    body,
  );
}

/* Authenticated Shell */
function renderWorkspace() {
  const navItems = [
    { id: 'overview', label: t('navOverview'), shortLabel: t('navOverviewShort') },
    { id: 'organization', label: t('navOrg'), shortLabel: t('navOrgShort') },
    { id: 'ledger', label: t('navLedger'), shortLabel: t('navLedgerShort') },
    { id: 'users', label: t('navUsers'), shortLabel: t('navUsersShort') },
    { id: 'security', label: t('navSecurity'), shortLabel: t('navSecurityShort') },
    { id: 'audit', label: t('navAudit'), shortLabel: t('navAuditShort') },
  ];
  const titles = {
    overview: t('navOverview'),
    organization: t('navOrg'),
    ledger: t('navLedger'),
    users: t('navUsers'),
    security: t('navSecurity'),
    audit: t('navAudit'),
  };

  let mainView;
  if (state.page === 'overview') mainView = renderOverview();
  else if (state.page === 'organization') mainView = renderOrganization();
  else if (state.page === 'ledger') mainView = renderLedger();
  else if (state.page === 'users') mainView = renderUsersAndRoles();
  else if (state.page === 'security') mainView = renderSecurity();
  else mainView = renderAudit();

  const companies = state.session.companies || [];
  const buildCompanySwitcher = () => (
    companies.length > 1
      ? h('select', {
          className: 'company-select',
          'aria-label': t('activeCompany'),
          onChange: async (e) => {
            const targetId = e.target.value;
            try {
              await api('/api/auth/switch-company', { method: 'POST', body: { companyId: targetId } });
              state.session = await api('/api/auth/me');
              syncSessionTiming(state.session?.session);
              showToast(t('switchedCompany', { name: state.session.company?.name || t('selectedCompanyFallback') }), 'ok');
              await loadPageData(state.page);
            } catch (err) {
              showToast(err.message, 'error');
              e.target.value = state.session.companyId;
            }
          },
        }, ...companies.map((c) => h('option', { value: c.id, selected: c.id === state.session.companyId }, `${c.code} — ${c.name}`)))
      : null
  );

  return h(
    'div',
    { className: 'workspace' },
    h('div', {
      className: `sidebar-backdrop ${state.mobileMenuOpen ? 'open' : ''}`,
      'aria-hidden': 'true',
      onClick: () => { state.mobileMenuOpen = false; render(); },
    }),
    h(
      'aside',
      { className: `sidebar ${state.mobileMenuOpen ? 'open' : ''}`, 'aria-label': t('workspaceSidebar') },
      h(
        'div',
        { className: 'sidebar-head' },
        h('div', { className: 'sidebar-brand' }, t('brand')),
        h('button', {
          type: 'button',
          className: 'sidebar-close',
          'aria-label': t('closeNavMenu'),
          onClick: () => { state.mobileMenuOpen = false; render(); },
        }, svgIcon('close')),
      ),
      companies.length > 1 ? h(
        'div',
        { className: 'sidebar-company-box' },
        h('span', { className: 'sidebar-company-label' }, t('activeCompany')),
        buildCompanySwitcher(),
      ) : null,
      h(
        'nav',
        { className: 'sidebar-nav', 'aria-label': t('primaryNav') },
        ...navItems.map((item) =>
          h('button', {
            type: 'button',
            className: `nav-item ${state.page === item.id ? 'active' : ''}`,
            'aria-current': state.page === item.id ? 'page' : null,
            onClick: () => navigate(item.id),
          }, svgIcon(item.id), item.label),
        ),
        h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer', className: 'nav-item' }, svgIcon('docs'), t('apiReference')),
      ),
      h(
        'div',
        { className: 'sidebar-footer' },
        h('button', {
          type: 'button',
          className: 'nav-item',
          onClick: () => signOutCurrentSession(''),
        }, svgIcon('logout', 'rtl-flip'), t('signOut')),
      ),
    ),
    h(
      'div',
      { className: 'main-col' },
      h(
        'header',
        { className: 'topbar' },
        h(
          'div',
          { className: 'topbar-left' },
          h('button', {
            type: 'button',
            className: 'menu-toggle',
            'aria-label': t('openNavMenu'),
            'aria-expanded': state.mobileMenuOpen ? 'true' : 'false',
            onClick: () => { state.mobileMenuOpen = !state.mobileMenuOpen; render(); },
          }, svgIcon('menu')),
          h('div', { className: 'breadcrumbs' },
            h('span', { className: 'breadcrumbs-prefix' }, t('breadcrumbPrefix')),
            h('strong', null, titles[state.page]),
          ),
        ),
        h(
          'div',
          { className: 'topbar-right' },
          companies.length > 1 ? h('div', { className: 'topbar-company-wrap' }, buildCompanySwitcher()) : null,
          buildLanguageSelector(false),
          h('span', { className: 'user-meta' }, state.session.user.username),
        ),
      ),
      h('div', { id: 'session-banner-slot', className: 'session-banner-slot' }),
      h('main', null, mainView),
    ),
    h(
      'nav',
      { className: 'bottom-tabs', 'aria-label': t('quickNav') },
      ...navItems.map((item) =>
        h('button', {
          type: 'button',
          className: `bottom-tab ${state.page === item.id ? 'active' : ''}`,
          'aria-current': state.page === item.id ? 'page' : null,
          onClick: () => navigate(item.id),
        }, svgIcon(item.id), h('span', { className: 'bottom-tab-label' }, item.shortLabel)),
      ),
    ),
  );
}

function render() {
  applyDocumentLocale();
  if (!state.boot) {
    appRoot.replaceChildren(
      h('div', { className: 'boot-loader' },
        h('div', { className: 'boot-title' }, t('brand')),
        h('div', { className: 'boot-sub' }, t('loadingStatus')),
      ),
    );
    return;
  }
  if (!state.boot.initialized) {
    appRoot.replaceChildren(renderBootstrapView());
    return;
  }
  if (!state.session) {
    appRoot.replaceChildren(renderAuthView());
    return;
  }
  appRoot.replaceChildren(renderWorkspace());
  updateSessionBannerDom();
}

async function init() {
  applyDocumentLocale();
  render();
  try {
    await ensureCsrf();
    await loadBootstrapAndSession();
    render();
    if (state.session) await loadPageData('overview');
  } catch (err) {
    appRoot.replaceChildren(
      h('div', { className: 'boot-loader' },
        h('div', { className: 'boot-title' }, t('unableToReachApi')),
        h('div', { className: 'boot-sub' }, err.message),
        h('button', { type: 'button', className: 'btn btn-primary', style: 'margin-top:12px;', onClick: init }, t('retry')),
      ),
    );
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (modalRoot.childElementCount > 0) {
    closeModal();
  } else if (state.mobileMenuOpen) {
    state.mobileMenuOpen = false;
    render();
  }
});

init();
