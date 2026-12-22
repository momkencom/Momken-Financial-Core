/* Momken Financial Core — Admin Console (XSS-safe DOM builder, zero innerHTML) */

const state = {
  boot: null,          // { initialized, requiresBootstrapToken, installation?, companies? }
  csrfToken: null,
  session: null,       // /api/auth/me response
  page: 'overview',    // overview | organization | users | security | audit
  orgTab: 'companies', // companies | legal-entities | branches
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
    audit: { items: [], total: 0, limit: 25, offset: 0, actions: [] },
  },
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

function showToast(message, kind = 'info') {
  const item = h('div', { className: `toast ${kind}` }, message);
  toastRoot.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 4200);
}

async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label, 'ok');
  } catch {
    showToast('Select and copy the text manually.', 'info');
  }
}

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function hasPerm(code) {
  return Boolean(state.session?.permissions?.includes(code));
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
      handleSessionExpired(msg);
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

function handleSessionExpired(reason = 'Your session timed out due to inactivity. Please sign in again.') {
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
  const t = state.sessionTiming;
  if (!t || t.extending) return;
  t.extending = true;
  const bannerBtn = document.getElementById('session-extend-btn');
  if (bannerBtn) {
    bannerBtn.disabled = true;
    bannerBtn.textContent = 'Extending…';
  }
  const secBtn = document.getElementById('sec-extend-btn');
  if (secBtn) {
    secBtn.disabled = true;
    secBtn.textContent = 'Extending…';
  }
  try {
    const res = await api('/api/auth/session/extend', { method: 'POST' });
    syncSessionTiming(res.session);
    showToast('Session token rotated and extended.', 'ok');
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
      latestBannerBtn.textContent = 'Extend Token';
    }
    const latestSecBtn = document.getElementById('sec-extend-btn');
    if (latestSecBtn) {
      latestSecBtn.disabled = false;
      latestSecBtn.textContent = 'Extend Token';
    }
  }
}

function updateSessionBannerDom() {
  const t = state.sessionTiming;
  const slot = document.getElementById('session-banner-slot');
  if (!t || !state.session) {
    if (slot && slot.childElementCount > 0) slot.replaceChildren();
    return;
  }
  const serverNow = Date.now() + t.clockOffsetMs;
  const remainingMs = t.expiresAtMs - serverNow;
  if (remainingMs <= 0) {
    handleSessionExpired();
    return;
  }
  const countdownText = fmtCountdown(remainingMs);
  const secCountdown = document.getElementById('sec-session-countdown');
  if (secCountdown) secCountdown.textContent = countdownText;

  if (!slot) return;
  const warningMs = t.idleWarningSeconds * 1000;
  if (remainingMs > warningMs) {
    t.bannerScrolledIntoView = false;
    if (slot.childElementCount > 0) slot.replaceChildren();
    return;
  }

  const canExtend = t.maxExpiresAtMs - serverNow > 5000 && t.maxExpiresAtMs - t.expiresAtMs > 1000;
  const existingCountdown = document.getElementById('session-banner-countdown');
  const existingKind = slot.dataset.bannerMode;
  const nextMode = canExtend ? 'extendable' : 'maxed';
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
        h('span', null, canExtend ? 'Idle session expiring soon' : 'Maximum session lifetime reached'),
        h('span', { className: 'meta-line', 'aria-hidden': 'true' }, '·'),
        h('span', { id: 'session-banner-countdown', className: 'session-banner-countdown' }, countdownText),
      ),
      h(
        'div',
        { className: 'session-banner-desc' },
        canExtend
          ? 'Extend now to rotate your session token and reset the idle timeout window.'
          : 'Save your changes and sign in again to start a new session.',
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
            disabled: t.extending,
            onClick: extendCurrentSession,
          }, t.extending ? 'Extending…' : 'Extend Token')
        : null,
      h('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => signOutCurrentSession(''),
      }, 'Sign Out'),
    ),
  );
  slot.replaceChildren(banner);
  if (!t.bannerScrolledIntoView && window.innerWidth < 1024) {
    t.bannerScrolledIntoView = true;
    banner.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(name) {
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
    { className: 'skeleton-wrap', 'aria-busy': 'true', 'aria-label': 'Loading records' },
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
        h('button', { type: 'button', className: 'btn-link', onClick: closeModal }, 'Close'),
      ),
      h('div', { className: 'modal-body' }, body),
      footer ? h('div', { className: 'modal-foot' }, footer) : null,
    ),
  );
  modalRoot.appendChild(backdrop);
}

function confirmAction({ title, message, confirmLabel = 'Confirm', danger = false, onConfirm }) {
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
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, 'Cancel'),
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
      h('div', { className: 'secret-box' }, tokenValue),
    ),
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => copyText(tokenValue, 'Token copied') }, 'Copy Token'),
      filename ? h('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => downloadText(filename, tokenValue, 'text/plain;charset=utf-8'),
      }, 'Download') : null,
      h('button', { type: 'button', className: 'btn btn-primary', onClick: closeModal }, 'Done'),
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
    } else if (page === 'users') {
      const jobs = [];
      if (hasPerm('users.read')) jobs.push(api('/api/rbac/users').then((r) => { state.data.users = r; }));
      if (hasPerm('roles.read')) jobs.push(api('/api/rbac/roles').then((r) => { state.data.roles = r; }));
      if (hasPerm('rbac.permissions.read')) jobs.push(api('/api/rbac/permissions').then((r) => { state.data.permissions = r; }));
      await Promise.all(jobs);
    } else if (page === 'security') {
      const jobs = [
        api('/api/auth/mfa/status').then((r) => { state.data.mfaStatus = r; }),
        api('/api/auth/sessions').then((r) => { state.data.sessions = r; }),
      ];
      if (state.session.isAdministrator) {
        jobs.push(api('/api/rbac/security/mfa/policy').then((r) => { state.data.mfaPolicy = r; }));
      }
      await Promise.all(jobs);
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
      state.data.audit = await api(`/api/accounts/audit-events?${qs.toString()}`);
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
      h('div', { className: 'entry-brand' }, 'Momken Financial Core'),
      h(
        'div',
        { className: 'entry-footer' },
        h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer' }, 'OpenAPI Docs'),
        h('span', null, '·'),
        h('a', { href: '/api/health/ready', target: '_blank', rel: 'noopener noreferrer' }, 'Readiness'),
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
    { label: '1. Install', title: 'Installation & Company' },
    { label: '2. Entity', title: 'Entity & Branch' },
    { label: '3. Admin', title: 'Administrator' },
  ];

  const setField = (key) => (e) => { draft[key] = e.target.value; };

  let stepFields;
  if (step === 0) {
    stepFields = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'field' },
        h('label', { for: 'bs-inst' }, 'Installation name'),
        h('input', { id: 'bs-inst', type: 'text', required: true, maxlength: 160, placeholder: 'Momken Group Production', value: draft.installationName, onInput: setField('installationName') }),
      ),
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-ccode' }, 'Primary company code'),
          h('input', { id: 'bs-ccode', type: 'text', required: true, maxlength: 40, placeholder: 'MAIN', value: draft.companyCode, onInput: setField('companyCode') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-cname' }, 'Primary company name'),
          h('input', { id: 'bs-cname', type: 'text', required: true, maxlength: 200, placeholder: 'Momken Holdings Ltd.', value: draft.companyName, onInput: setField('companyName') }),
        ),
      ),
    );
  } else if (step === 1) {
    stepFields = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-lcode' }, 'Legal entity code'),
          h('input', { id: 'bs-lcode', type: 'text', required: true, maxlength: 40, placeholder: 'LE-01', value: draft.legalEntityCode, onInput: setField('legalEntityCode') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-lname' }, 'Legal entity name'),
          h('input', { id: 'bs-lname', type: 'text', required: true, maxlength: 200, placeholder: 'Momken Financial LLC', value: draft.legalEntityName, onInput: setField('legalEntityName') }),
        ),
      ),
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-bcode' }, 'Branch code'),
          h('input', { id: 'bs-bcode', type: 'text', required: true, maxlength: 40, placeholder: 'HQ', value: draft.branchCode, onInput: setField('branchCode') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-bname' }, 'Branch name'),
          h('input', { id: 'bs-bname', type: 'text', required: true, maxlength: 200, placeholder: 'Head Office', value: draft.branchName, onInput: setField('branchName') }),
        ),
      ),
    );
  } else {
    stepFields = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'form-grid-2' },
        h('div', { className: 'field' },
          h('label', { for: 'bs-user' }, 'Administrator username'),
          h('input', { id: 'bs-user', type: 'text', required: true, minlength: 3, maxlength: 120, value: draft.username, onInput: setField('username') }),
        ),
        h('div', { className: 'field' },
          h('label', { for: 'bs-pass' }, 'Administrator password'),
          h('input', { id: 'bs-pass', type: 'password', required: true, minlength: 14, maxlength: 256, autocomplete: 'new-password', placeholder: 'At least 14 characters', value: draft.password, onInput: setField('password') }),
          h('div', { className: 'hint' }, '14–256 characters. Stored with per-user salted scrypt hash.'),
        ),
      ),
      state.boot?.requiresBootstrapToken
        ? h('div', { className: 'field' },
            h('label', { for: 'bs-token' }, 'Bootstrap token'),
            h('input', { id: 'bs-token', type: 'password', required: true, placeholder: 'Enter configured MFC_BOOTSTRAP_TOKEN', value: draft.bootstrapToken, onInput: setField('bootstrapToken') }),
          )
        : h('div', { className: 'notice' }, 'First-run setup locks permanently once the initial installation and administrator account are saved.'),
    );
  }

  const onSubmit = async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';
    if (step === 0) {
      if (!draft.installationName.trim() || !draft.companyCode.trim() || !draft.companyName.trim()) {
        errBox.textContent = 'Enter an installation name, company code, and company name.';
        errBox.style.display = 'block';
        return;
      }
      state.bootstrapStep = 1;
      render();
      return;
    }
    if (step === 1) {
      if (!draft.legalEntityCode.trim() || !draft.legalEntityName.trim() || !draft.branchCode.trim() || !draft.branchName.trim()) {
        errBox.textContent = 'Enter codes and names for both the initial legal entity and branch.';
        errBox.style.display = 'block';
        return;
      }
      state.bootstrapStep = 2;
      render();
      return;
    }
    if (draft.username.trim().length < 3) {
      errBox.textContent = 'Username must contain at least 3 characters.';
      errBox.style.display = 'block';
      return;
    }
    if (draft.password.length < 14) {
      errBox.textContent = 'Administrator password must be at least 14 characters long.';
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
      showToast('Installation initialized. You can sign in now.', 'ok');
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
      'First-install platform setup',
      'Initialize this isolated Momken Financial Core installation with your primary company, legal entity, branch, and initial Administrator account.',
      [
        'Atomic one-time database provisioning',
        '18 built-in RBAC permissions seeded automatically',
        'Permanent lockout after the first installation is saved',
      ],
    ),
    h(
      'main',
      { className: 'entry-main' },
      h(
        'form',
        { className: 'entry-panel', onSubmit },
        h('h2', null, 'Guided installation setup'),
        h('p', { className: 'subtitle' }, 'No installation exists in this database yet. Complete all three steps to unlock the console.'),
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
            ? h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { state.bootstrapStep -= 1; render(); } }, 'Back')
            : h('span'),
          h('button', { type: 'submit', className: 'btn btn-primary' }, step < 2 ? 'Continue' : 'Initialize Installation'),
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
    const passInput = h('input', { id: 'li-pass', type: 'password', required: true, autocomplete: 'current-password', placeholder: 'Enter password' });
    const mfaType = h('select', { id: 'li-mfatype' },
      h('option', { value: 'none' }, 'Not enabled'),
      h('option', { value: 'totp' }, 'Authenticator code (6 digits)'),
      h('option', { value: 'recovery' }, 'Recovery code'),
    );
    const mfaInput = h('input', { id: 'li-mfa', type: 'text', autocomplete: 'one-time-code', placeholder: 'Code' });
    const mfaField = h('div', { className: 'field', style: 'display:none;' }, h('label', { for: 'li-mfa' }, 'Verification code'), mfaInput);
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
      h('div', { className: 'field' }, h('label', { for: 'li-company' }, 'Company'), companySel),
      h('div', { className: 'field' }, h('label', { for: 'li-user' }, 'Username'), userInput),
      h('div', { className: 'field' }, h('label', { for: 'li-pass' }, 'Password'), passInput),
      h('div', { className: 'field' }, h('label', { for: 'li-mfatype' }, 'Two-factor authentication'), mfaType),
      mfaField,
      errBox,
      okBox,
      h('button', { type: 'submit', className: 'btn btn-primary', style: 'width:100%;margin-top:4px;' }, 'Sign In'),
    );
  } else {
    const isActivate = state.authTab === 'activate';
    const tokenInput = h('input', { id: 'tok-val', type: 'text', required: true, minlength: 80, placeholder: 'Paste one-time token' });
    const passInput = h('input', { id: 'tok-pass', type: 'password', required: true, minlength: 12, autocomplete: 'new-password', placeholder: '12+ chars, upper, lower, number' });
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
            okBox.textContent = isActivate
              ? 'Account activated. Switch to Sign In to access the console.'
              : 'Password updated and prior sessions revoked. You may sign in now.';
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
      h('div', { className: 'field' }, h('label', { for: 'tok-val' }, isActivate ? 'Invitation token' : 'Password reset token'), tokenInput),
      h('div', { className: 'field' }, h('label', { for: 'tok-pass' }, 'New password'), passInput,
        h('div', { className: 'hint' }, 'Must contain 12–256 characters with uppercase, lowercase, and a number.')),
      errBox,
      okBox,
      h('button', { type: 'submit', className: 'btn btn-primary', style: 'width:100%;margin-top:4px;' }, isActivate ? 'Activate Account' : 'Reset Password'),
    );
  }

  return h(
    'div',
    { className: 'entry-shell' },
    entryAside(
      installation?.name || 'Financial Core Console',
      'Sign in to manage companies, legal entities, branches, role-based access, multi-factor policies, and security audit records.',
      [
        'Company-scoped session isolation with signed HttpOnly cookies',
        'Double-submit CSRF & Origin validation on every mutation',
        'Single-use TOTP MFA with recovery code rotation',
      ],
    ),
    h(
      'main',
      { className: 'entry-main' },
      h(
        'div',
        { className: 'entry-panel narrow' },
        h('h2', null, state.authTab === 'login' ? 'Sign in' : state.authTab === 'activate' ? 'Activate invitation' : 'Reset password'),
        h('p', { className: 'subtitle' }, installation ? `Installation: ${installation.name}` : 'Authenticate with your company account.'),
        state.authNotice ? h('div', { className: 'notice warn', style: 'margin-bottom:16px;' }, state.authNotice) : null,
        h(
          'div',
          { className: 'segmented', style: 'margin-bottom:20px;width:100%;' },
          h('button', { type: 'button', style: 'flex:1;', className: `seg-btn ${state.authTab === 'login' ? 'active' : ''}`, onClick: () => { state.authTab = 'login'; state.authNotice = ''; render(); } }, 'Sign In'),
          h('button', { type: 'button', style: 'flex:1;', className: `seg-btn ${state.authTab === 'activate' ? 'active' : ''}`, onClick: () => { state.authTab = 'activate'; state.authNotice = ''; render(); } }, 'Activate'),
          h('button', { type: 'button', style: 'flex:1;', className: `seg-btn ${state.authTab === 'reset' ? 'active' : ''}`, onClick: () => { state.authTab = 'reset'; state.authNotice = ''; render(); } }, 'Reset'),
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
        h('h1', null, company ? company.name : 'Overview'),
        h('p', null, `${state.session.installation?.name || ''} · ${company?.code || ''} · ${state.session.user.mfaEnabled ? 'MFA enabled' : 'MFA not enrolled'}`),
      ),
      h(
        'div',
        { className: 'actions-row' },
        h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer', className: 'btn btn-secondary' }, 'API Reference'),
        hasPerm('users.manage') ? h('button', { type: 'button', className: 'btn btn-primary', onClick: () => { navigate('users'); setTimeout(openInviteModal, 50); } }, 'Invite User') : null,
      ),
    ),
    h(
      'section',
      { className: 'kpi-strip' },
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, 'Companies'),
        h('div', { className: 'kpi-value' }, hasPerm('organization.read') ? state.data.companies.length : '—'),
        h('div', { className: 'kpi-note' }, `${state.data.legalEntities.length} legal entities in active company`),
      ),
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, 'Branches'),
        h('div', { className: 'kpi-value' }, hasPerm('organization.read') ? state.data.branches.length : '—'),
        h('div', { className: 'kpi-note' }, 'Operating units in active company'),
      ),
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, 'Users & Roles'),
        h('div', { className: 'kpi-value' }, hasPerm('users.read') ? state.data.users.length : '—'),
        h('div', { className: 'kpi-note' }, `${state.data.roles.length} roles configured`),
      ),
      h('div', { className: 'kpi-cell' },
        h('div', { className: 'kpi-label' }, 'Audit Events'),
        h('div', { className: 'kpi-value' }, hasPerm('audit.read') ? (state.data.audit?.total ?? 0) : '—'),
        h('div', { className: 'kpi-note' }, company?.mfaRequired ? 'Company MFA mandatory' : 'Company MFA optional'),
      ),
    ),
    h(
      'div',
      { className: 'grid-2' },
      h(
        'section',
        { className: 'panel' },
        h('div', { className: 'panel-header' }, h('h2', null, 'Recent audit activity'), h('button', { type: 'button', className: 'btn-link', onClick: () => navigate('audit') }, 'View all')),
        recentAudit.length
          ? renderResponsiveData(
              h(
                'table',
                { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, 'Action'), h('th', null, 'Actor'), h('th', null, 'Time (UTC)'))),
                h('tbody', null, ...recentAudit.slice(0, 6).map((row) =>
                  h('tr', null,
                    h('td', { className: 'strong mono small' }, row.action),
                    h('td', null, row.actorUsername || 'System'),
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
                    `Actor: ${row.actorUsername || 'System'}`,
                    row.targetUsername ? ` · Target: ${row.targetUsername}` : '',
                    ` · ${fmtDate(row.createdAt).slice(0, 10)}`,
                  ),
                ),
              ),
            )
          : state.loading.overview
            ? renderSkeleton(4)
            : h('div', { className: 'empty-state' }, h('strong', null, 'No audit events yet'), h('span', null, 'Changes to roles, users, organization, and MFA will appear here.')),
      ),
      h(
        'section',
        { className: 'panel' },
        h('div', { className: 'panel-header' }, h('h2', null, 'Operational shortcuts')),
        h(
          'div',
          { className: 'quick-list' },
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, 'Security & TOTP MFA'), h('div', { className: 'quick-desc' }, state.session.user.mfaEnabled ? 'Manage recovery codes and active sessions.' : 'Enroll an authenticator app to protect your account.')),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('security') }, 'Open'),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, 'Organization structure'), h('div', { className: 'quick-desc' }, 'Manage companies, legal entities, and branches.')),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('organization') }, 'Manage'),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, 'Users & RBAC policies'), h('div', { className: 'quick-desc' }, 'Configure custom roles and permission assignments.')),
            h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => navigate('users') }, 'Manage'),
          ),
          h('div', { className: 'quick-row' },
            h('div', null, h('div', { className: 'quick-title' }, 'Interactive Swagger Docs'), h('div', { className: 'quick-desc' }, 'Inspect and test every REST endpoint with OpenAPI 3.0.')),
            h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer', className: 'btn btn-secondary btn-sm' }, 'Launch'),
          ),
        ),
      ),
    ),
  );
}

/* Organization View & Modals */
function openOrgModal(kind, existing = null) {
  const isCompany = kind === 'company';
  const label = isCompany ? 'Company' : kind === 'legal-entity' ? 'Legal Entity' : 'Branch';
  const endpoint = isCompany ? '/api/organization/companies' : kind === 'legal-entity' ? '/api/organization/legal-entities' : '/api/organization/branches';
  const codeInput = h('input', { type: 'text', required: true, maxlength: 40, placeholder: 'CODE', value: existing?.code || '' });
  const nameInput = h('input', { type: 'text', required: true, maxlength: 200, placeholder: `${label} name`, value: existing?.name || '' });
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
          showToast(`${label} ${existing ? 'updated' : 'created'}.`, 'ok');
          if (isCompany) {
            state.session = await api('/api/auth/me');
            state.boot = await api('/api/bootstrap/status');
          }
          await loadPageData('organization');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, 'Code'), codeInput, h('div', { className: 'hint' }, 'Letters, numbers, dot, underscore, or hyphen (auto-uppercased).')),
    h('div', { className: 'field' }, h('label', null, 'Name'), nameInput),
    activeInput ? h('label', { className: 'check-row' }, activeInput, h('div', null, h('div', { className: 'check-title' }, 'Active company'), h('div', { className: 'check-desc' }, 'Current active session company cannot be deactivated.'))) : null,
    errBox,
  );

  openModal({
    title: `${existing ? 'Edit' : 'Create'} ${label}`,
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, 'Cancel'),
      h('button', { type: 'submit', form: 'org-form', className: 'btn btn-primary' }, existing ? 'Save Changes' : `Create ${label}`),
    ],
  });
}

function renderOrganization() {
  if (!hasPerm('organization.read')) {
    return h('div', { className: 'content' }, h('div', { className: 'notice warn' }, 'You do not have permission (organization.read) to view organization records.'));
  }
  const canManage = hasPerm('organization.manage');
  const tab = state.orgTab;
  let tableContent;
  let createBtn = null;

  if (tab === 'companies') {
    if (canManage) createBtn = h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openOrgModal('company') }, 'New Company');
    tableContent = state.data.companies.length
      ? renderResponsiveData(
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, 'Code'), h('th', null, 'Company Name'), h('th', null, 'Status'), h('th', { className: 'num' }, 'Entities'), h('th', { className: 'num' }, 'Branches'), h('th', { className: 'num' }, 'Members'), canManage ? h('th', { className: 'num' }, 'Actions') : null)),
            h('tbody', null, ...state.data.companies.map((c) =>
              h('tr', null,
                h('td', { className: 'mono strong' }, c.code),
                h('td', null, c.name, c.id === state.session.companyId ? h('span', { className: 'meta-line' }, ' · Active context') : null),
                h('td', null, h('span', { className: c.isActive ? 'state-ok' : 'state-muted' }, c.isActive ? 'Active' : 'Inactive')),
                h('td', { className: 'num' }, c._count?.legalEntities ?? 0),
                h('td', { className: 'num' }, c._count?.branches ?? 0),
                h('td', { className: 'num' }, c._count?.memberships ?? 0),
                canManage ? h('td', { className: 'num' }, h('button', { type: 'button', className: 'btn-link', onClick: () => openOrgModal('company', c) }, 'Edit')) : null,
              ),
            )),
          ),
          state.data.companies.map((c) =>
            h('div', { className: 'mobile-item-card' },
              h('div', { className: 'mobile-item-head' },
                h('div', { className: 'mobile-item-title' }, h('span', { className: 'mono' }, c.code), ` · ${c.name}`),
                h('span', { className: c.isActive ? 'state-ok' : 'state-muted' }, c.isActive ? 'Active' : 'Inactive'),
              ),
              h('div', { className: 'mobile-item-meta tabular' },
                `${c._count?.legalEntities ?? 0} entities · ${c._count?.branches ?? 0} branches · ${c._count?.memberships ?? 0} members`,
                c.id === state.session.companyId ? ' · Current context' : '',
              ),
              canManage ? h('div', { className: 'mobile-item-actions' },
                h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openOrgModal('company', c) }, 'Edit Company'),
              ) : null,
            ),
          ),
        )
      : state.loading.organization
        ? renderSkeleton(4)
        : h('div', { className: 'empty-state' }, h('strong', null, 'No companies found'));
  } else {
    const isLE = tab === 'legal-entities';
    const items = isLE ? state.data.legalEntities : state.data.branches;
    const kind = isLE ? 'legal-entity' : 'branch';
    const endpoint = isLE ? '/api/organization/legal-entities' : '/api/organization/branches';
    const singular = isLE ? 'Legal Entity' : 'Branch';
    if (canManage) createBtn = h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openOrgModal(kind) }, `New ${singular}`);
    const deleteItem = (item) => confirmAction({
      title: `Delete ${singular}`,
      message: `Remove "${item.code} — ${item.name}" from the active company?`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        await api(`${endpoint}/${item.id}`, { method: 'DELETE' });
        showToast(`${singular} deleted.`, 'ok');
        await loadPageData('organization');
      },
    });
    tableContent = items.length
      ? renderResponsiveData(
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, 'Code'), h('th', null, 'Name'), h('th', null, 'ID'), canManage ? h('th', { className: 'num' }, 'Actions') : null)),
            h('tbody', null, ...items.map((item) =>
              h('tr', null,
                h('td', { className: 'mono strong' }, item.code),
                h('td', null, item.name),
                h('td', { className: 'mono small muted' }, item.id),
                canManage ? h('td', { className: 'num nowrap' },
                  h('button', { type: 'button', className: 'btn-link', onClick: () => openOrgModal(kind, item) }, 'Edit'),
                  h('button', { type: 'button', className: 'btn-link danger', onClick: () => deleteItem(item) }, 'Delete'),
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
                h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openOrgModal(kind, item) }, 'Edit'),
                h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => deleteItem(item) }, 'Delete'),
              ) : null,
            ),
          ),
        )
      : state.loading.organization
        ? renderSkeleton(4)
        : h('div', { className: 'empty-state' },
            h('strong', null, `No ${isLE ? 'legal entities' : 'branches'} yet`),
            h('span', null, `Add the first ${singular.toLowerCase()} for ${state.session.company?.name || 'this company'}.`),
            canManage ? h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openOrgModal(kind) }, `New ${singular}`) : null,
          );
  }

  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null,
        h('h1', null, 'Organization'),
        h('p', null, `Companies across the installation; legal entities and branches scoped to ${state.session.company?.name || ''}.`),
      ),
      createBtn ? h('div', { className: 'actions-row' }, createBtn) : null,
    ),
    h(
      'div',
      { className: 'segmented' },
      h('button', { type: 'button', className: `seg-btn ${tab === 'companies' ? 'active' : ''}`, onClick: () => { state.orgTab = 'companies'; render(); } }, 'Companies'),
      h('button', { type: 'button', className: `seg-btn ${tab === 'legal-entities' ? 'active' : ''}`, onClick: () => { state.orgTab = 'legal-entities'; render(); } }, 'Legal Entities'),
      h('button', { type: 'button', className: `seg-btn ${tab === 'branches' ? 'active' : ''}`, onClick: () => { state.orgTab = 'branches'; render(); } }, 'Branches'),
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
            'Invitation created',
            `Share this one-time activation token securely with "${result.user.username}". It expires in 24 hours.`,
            result.activationToken,
            `mfc-invite-${result.user.username}.txt`,
          );
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, 'Username'), userInput, h('div', { className: 'hint' }, '3–120 characters: letters, numbers, dot, underscore, or hyphen.')),
    checks.length
      ? h('div', { className: 'field' },
          h('label', null, 'Initial non-system roles (optional)'),
          h('div', { className: 'perm-grid' }, ...checks.map((c) => h('label', { className: 'check-row' }, c.input, h('span', { className: 'check-title' }, c.name)))),
        )
      : h('div', { className: 'notice' }, 'Only custom roles without mandatory MFA can be assigned during invitation. You can assign roles after activation.'),
    errBox,
  );

  openModal({
    title: 'Invite user',
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, 'Cancel'),
      h('button', { type: 'submit', form: 'invite-form', className: 'btn btn-primary' }, 'Create Invitation'),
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
          showToast('Role assignments updated.', 'ok');
          await loadPageData('users');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('p', { style: 'margin:0;' }, `Assign roles to ${member.user.username}:`),
    h('div', { className: 'perm-grid' }, ...checks.map((c) =>
      h('label', { className: 'check-row' },
        c.input,
        h('div', null,
          h('div', { className: 'check-title' }, c.name),
          (c.isSystem || c.mfaRequired) ? h('div', { className: 'check-desc' }, [c.isSystem ? 'System role' : null, c.mfaRequired ? 'MFA required' : null].filter(Boolean).join(' · ')) : null,
        ),
      ),
    )),
    errBox,
  );
  openModal({
    title: 'Manage member roles',
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, 'Cancel'),
      h('button', { type: 'submit', form: 'assign-roles-form', className: 'btn btn-primary' }, 'Save Roles'),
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
          showToast(`Role ${existing ? 'renamed' : 'created'}.`, 'ok');
          await loadPageData('users');
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'block';
        }
      },
    },
    h('div', { className: 'field' }, h('label', null, 'Role name'), input),
    errBox,
  );
  openModal({
    title: existing ? 'Rename role' : 'Create custom role',
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, 'Cancel'),
      h('button', { type: 'submit', form: 'role-name-form', className: 'btn btn-primary' }, existing ? 'Save' : 'Create Role'),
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
    placeholder: 'Enter your current password',
  });
  const errBox = h('div', { className: 'notice error', style: 'display:none;' });
  const submitBtn = h('button', { type: 'submit', form: 'rbac-security-confirm-form', className: 'btn btn-primary' }, 'Verify & Save');

  const reasons = [];
  if (touchedSensitive.length) {
    reasons.push(`modifies elevated permissions (${touchedSensitive.join(', ')})`);
  }
  if (memberCount > 0) {
    reasons.push(`affects ${memberCount} currently assigned member${memberCount === 1 ? '' : 's'}`);
  }
  const warningText = reasons.length
    ? `Security confirmation required: this update ${reasons.join(' and ')}. Re-enter your current password to commit these changes.`
    : 'Security confirmation required: re-enter your current password before applying these RBAC permission changes.';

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
          errBox.textContent = 'Enter your current password to confirm these changes.';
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
          showToast('Sensitive RBAC permissions updated.', 'ok');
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
                h('div', { className: 'perm-diff-label grant' }, `Granting (${added.length})`),
                h('div', { className: 'mono small' }, added.join(', ')),
              )
            : null,
          removed.length
            ? h('div', { className: 'perm-diff-row' },
                h('div', { className: 'perm-diff-label revoke' }, `Revoking (${removed.length})`),
                h('div', { className: 'mono small' }, removed.join(', ')),
              )
            : null,
        )
      : null,
    h('div', { className: 'field' },
      h('label', { for: 'rbac-reauth-password' }, 'Current password'),
      passwordInput,
      h('div', { className: 'hint' }, `Role: ${role.name} · Re-verified on the server before saving.`),
    ),
    errBox,
  );

  openModal({
    title: 'Confirm sensitive RBAC changes',
    body: form,
    footer: [
      h('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => openRolePermissionsModal(role, nextCodes),
      }, 'Back to Matrix'),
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
            h('div', { className: 'check-title mono small' },
              perm.code,
              isSensitivePerm ? h('span', { className: 'state-warn' }, ' · Sensitive') : null,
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
          showToast('Permissions updated.', 'ok');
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
    role.isSystem ? h('div', { className: 'notice', style: 'margin-bottom:14px;' }, 'System role permissions are read-only and cannot be modified.') : null,
    !role.isSystem ? h('div', { className: 'notice', style: 'margin-bottom:14px;' },
      memberCount > 0
        ? `This role is assigned to ${memberCount} active member${memberCount === 1 ? '' : 's'}. Any permission change or modification of Sensitive permissions requires password confirmation.`
        : 'Adding or revoking permissions marked Sensitive requires password re-verification before saving.',
    ) : null,
    ...groupsEl,
    errBox,
  );
  openModal({
    title: `Permissions — ${role.name}`,
    wide: true,
    body: form,
    footer: [
      h('button', { type: 'button', className: 'btn btn-secondary', onClick: closeModal }, role.isSystem ? 'Close' : 'Cancel'),
      role.isSystem ? null : h('button', { type: 'submit', form: 'role-perms-form', className: 'btn btn-primary' }, 'Save Permissions'),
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
    if (canManageUsers) primaryAction = h('button', { type: 'button', className: 'btn btn-primary', onClick: openInviteModal }, 'Invite User');
    const resetUserPassword = (m) => confirmAction({
      title: 'Issue password reset',
      message: `Generate a one-time password reset token for "${m.user.username}"? Existing active tokens will be invalidated.`,
      confirmLabel: 'Generate Token',
      onConfirm: async () => {
        const res = await api('/api/accounts/password-resets', { method: 'POST', body: { membershipId: m.id } });
        showTokenModal('Password reset token', `Deliver this token securely to "${res.username}". Valid for 30 minutes.`, res.resetToken);
      },
    });
    const toggleMemberStatus = (m) => confirmAction({
      title: m.isActive ? 'Deactivate membership' : 'Activate membership',
      message: m.isActive ? `Deactivate "${m.user.username}" in this company and revoke active sessions?` : `Restore "${m.user.username}" membership in this company?`,
      confirmLabel: m.isActive ? 'Deactivate' : 'Activate',
      danger: m.isActive,
      onConfirm: async () => {
        await api(`/api/rbac/memberships/${m.id}/status`, { method: 'PATCH', body: { isActive: !m.isActive } });
        showToast('Membership status updated.', 'ok');
        await loadPageData('users');
      },
    });

    body = !hasPerm('users.read')
      ? h('div', { className: 'notice warn' }, 'Missing permission: users.read.')
      : h('section', { className: 'panel' },
          state.data.users.length
            ? renderResponsiveData(
                h('table', { className: 'data' },
                  h('thead', null, h('tr', null, h('th', null, 'Username'), h('th', null, 'Account Status'), h('th', null, 'MFA'), h('th', null, 'Roles'), h('th', { className: 'num' }, 'Actions'))),
                  h('tbody', null, ...state.data.users.map((m) => {
                    const isSelf = m.user.id === state.session.user.id;
                    const roleNames = m.roleLinks.map((l) => l.role.name).join(', ') || 'None';
                    return h('tr', null,
                      h('td', { className: 'strong' }, m.user.username, isSelf ? h('span', { className: 'meta-line' }, ' · You') : null),
                      h('td', null, h('span', { className: m.isActive && m.user.isActive ? 'state-ok' : 'state-muted' }, !m.user.isActive ? 'Pending activation' : m.isActive ? 'Active' : 'Disabled')),
                      h('td', null, h('span', { className: m.user.mfaEnabled ? 'state-ok' : 'state-muted' }, m.user.mfaEnabled ? 'Enrolled' : 'Not enrolled')),
                      h('td', null, roleNames),
                      h('td', { className: 'num nowrap' },
                        canManageRoles && !isSelf ? h('button', { type: 'button', className: 'btn-link', onClick: () => openAssignRolesModal(m) }, 'Roles') : null,
                        canManageUsers && m.isActive && m.user.isActive ? h('button', { type: 'button', className: 'btn-link', onClick: () => resetUserPassword(m) }, 'Reset') : null,
                        canManageUsers && !isSelf ? h('button', { type: 'button', className: `btn-link ${m.isActive ? 'danger' : ''}`, onClick: () => toggleMemberStatus(m) }, m.isActive ? 'Deactivate' : 'Activate') : null,
                      ),
                    );
                  })),
                ),
                state.data.users.map((m) => {
                  const isSelf = m.user.id === state.session.user.id;
                  const roleNames = m.roleLinks.map((l) => l.role.name).join(', ') || 'None';
                  const statusLabel = !m.user.isActive ? 'Pending activation' : m.isActive ? 'Active' : 'Disabled';
                  const actions = [
                    canManageRoles && !isSelf ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openAssignRolesModal(m) }, 'Roles') : null,
                    canManageUsers && m.isActive && m.user.isActive ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => resetUserPassword(m) }, 'Reset Password') : null,
                    canManageUsers && !isSelf ? h('button', { type: 'button', className: `btn btn-sm ${m.isActive ? 'btn-danger' : 'btn-secondary'}`, onClick: () => toggleMemberStatus(m) }, m.isActive ? 'Deactivate' : 'Activate') : null,
                  ].filter(Boolean);
                  return h('div', { className: 'mobile-item-card' },
                    h('div', { className: 'mobile-item-head' },
                      h('div', { className: 'mobile-item-title' }, m.user.username, isSelf ? ' · You' : ''),
                      h('span', { className: m.isActive && m.user.isActive ? 'state-ok' : 'state-muted' }, statusLabel),
                    ),
                    h('div', { className: 'mobile-item-meta' },
                      `MFA: ${m.user.mfaEnabled ? 'Enrolled' : 'Not enrolled'} · Roles: ${roleNames}`,
                    ),
                    actions.length ? h('div', { className: 'mobile-item-actions' }, ...actions) : null,
                  );
                }),
              )
            : state.loading.users
              ? renderSkeleton(4)
              : h('div', { className: 'empty-state' }, h('strong', null, 'No users found')),
        );
  } else {
    if (canManageRoles) primaryAction = h('button', { type: 'button', className: 'btn btn-primary', onClick: () => openRoleNameModal() }, 'New Role');
    const deleteRole = (r) => confirmAction({
      title: 'Delete role',
      message: `Delete the custom role "${r.name}"? All memberships must be detached first.`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        await api(`/api/rbac/roles/${r.id}`, { method: 'DELETE' });
        showToast('Role deleted.', 'ok');
        await loadPageData('users');
      },
    });
    body = !hasPerm('roles.read')
      ? h('div', { className: 'notice warn' }, 'Missing permission: roles.read.')
      : h('section', { className: 'panel' },
          state.data.roles.length
            ? renderResponsiveData(
                h('table', { className: 'data' },
                  h('thead', null, h('tr', null, h('th', null, 'Role'), h('th', null, 'Type'), h('th', null, 'MFA Policy'), h('th', { className: 'num' }, 'Permissions'), h('th', { className: 'num' }, 'Members'), h('th', { className: 'num' }, 'Actions'))),
                  h('tbody', null, ...state.data.roles.map((r) =>
                    h('tr', null,
                      h('td', { className: 'strong' }, r.name),
                      h('td', null, h('span', { className: 'state-muted' }, r.isSystem ? 'System' : 'Custom')),
                      h('td', null, h('span', { className: r.mfaRequired ? 'state-ok' : 'state-muted' }, r.mfaRequired ? 'Required' : 'Optional')),
                      h('td', { className: 'num' }, r.permissions?.length ?? 0),
                      h('td', { className: 'num' }, r._count?.memberships ?? 0),
                      h('td', { className: 'num nowrap' },
                        h('button', { type: 'button', className: 'btn-link', onClick: () => openRolePermissionsModal(r) }, r.isSystem ? 'View Permissions' : 'Permissions'),
                        canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn-link', onClick: () => openRoleNameModal(r) }, 'Rename') : null,
                        canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn-link danger', onClick: () => deleteRole(r) }, 'Delete') : null,
                      ),
                    ),
                  )),
                ),
                state.data.roles.map((r) => {
                  const actions = [
                    h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openRolePermissionsModal(r) }, r.isSystem ? 'View Permissions' : 'Permissions'),
                    canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => openRoleNameModal(r) }, 'Rename') : null,
                    canManageRoles && !r.isSystem ? h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => deleteRole(r) }, 'Delete') : null,
                  ].filter(Boolean);
                  return h('div', { className: 'mobile-item-card' },
                    h('div', { className: 'mobile-item-head' },
                      h('div', { className: 'mobile-item-title' }, r.name),
                      h('span', { className: 'state-muted' }, r.isSystem ? 'System' : 'Custom'),
                    ),
                    h('div', { className: 'mobile-item-meta tabular' },
                      `MFA: ${r.mfaRequired ? 'Required' : 'Optional'} · ${r.permissions?.length ?? 0} permissions · ${r._count?.memberships ?? 0} members`,
                    ),
                    h('div', { className: 'mobile-item-actions' }, ...actions),
                  );
                }),
              )
            : state.loading.users
              ? renderSkeleton(4)
              : h('div', { className: 'empty-state' }, h('strong', null, 'No roles found')),
        );
  }

  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null,
        h('h1', null, 'Users & Roles'),
        h('p', null, 'Manage company memberships, invitations, custom roles, and permission grants.'),
      ),
      primaryAction ? h('div', { className: 'actions-row' }, primaryAction) : null,
    ),
    h(
      'div',
      { className: 'segmented' },
      h('button', { type: 'button', className: `seg-btn ${tab === 'users' ? 'active' : ''}`, onClick: () => { state.usersTab = 'users'; render(); } }, 'Users'),
      h('button', { type: 'button', className: `seg-btn ${tab === 'roles' ? 'active' : ''}`, onClick: () => { state.usersTab = 'roles'; render(); } }, 'Roles & Permissions'),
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
      h('div', { className: 'notice warn' }, 'Store these one-time recovery codes in a secure location. Each code can only be used once and will not be shown again.'),
      h('div', { className: 'recovery-grid' }, ...state.recoveryCodes.map((c) => h('div', null, c))),
      h('div', { className: 'actions-row' },
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => copyText(state.recoveryCodes.join('\n'), 'Recovery codes copied') }, 'Copy All'),
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => downloadText('mfc-recovery-codes.txt', state.recoveryCodes.join('\n'), 'text/plain;charset=utf-8') }, 'Download'),
        h('button', { type: 'button', className: 'btn btn-primary btn-sm', onClick: () => { state.recoveryCodes = null; render(); } }, 'I Saved These Codes'),
      ),
    );
  } else if (mfa?.enabled) {
    const regenPass = h('input', { type: 'password', required: true, placeholder: 'Current password' });
    const regenCode = h('input', { type: 'text', required: true, placeholder: '6-digit TOTP or recovery code' });
    mfaSectionBody = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'notice success' }, `MFA is enabled. Remaining unused recovery codes: ${mfa.remainingRecoveryCodes}.`),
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
          h('div', { className: 'field' }, h('label', null, 'Password'), regenPass),
          h('div', { className: 'field' }, h('label', null, 'TOTP or recovery code'), regenCode),
        ),
        enrollErr,
        h('div', { className: 'actions-row' },
          h('button', { type: 'submit', className: 'btn btn-secondary btn-sm' }, 'Regenerate Recovery Codes'),
          h('button', {
            type: 'button',
            className: 'btn btn-danger btn-sm',
            onClick: async () => {
              enrollErr.style.display = 'none';
              const codeVal = regenCode.value.trim();
              if (!regenPass.value || !codeVal) {
                enrollErr.textContent = 'Enter your current password and a valid TOTP or recovery code first.';
                enrollErr.style.display = 'block';
                return;
              }
              confirmAction({
                title: 'Disable MFA',
                message: 'Disabling MFA revokes all active sessions, including this one. Continue?',
                confirmLabel: 'Disable MFA',
                danger: true,
                onConfirm: async () => {
                  const body = { password: regenPass.value };
                  if (/^\d{6}$/.test(codeVal)) body.totpCode = codeVal; else body.recoveryCode = codeVal;
                  await api('/api/auth/mfa/disable', { method: 'POST', body });
                  showToast('MFA disabled. Please sign in again.', 'ok');
                  state.session = null;
                  syncSessionTiming(null);
                  render();
                },
              });
            },
          }, 'Disable MFA'),
        ),
      ),
    );
  } else if (state.mfaEnrollment) {
    const codeInput = h('input', { type: 'text', required: true, minlength: 6, maxlength: 6, placeholder: '123456', autocomplete: 'one-time-code' });
    mfaSectionBody = h(
      'div',
      { className: 'form-stack' },
      h('div', { className: 'notice' }, 'Add this secret key manually in your authenticator app (TOTP, SHA1, 6 digits, 30s period), then enter the generated code to confirm.'),
      h('div', { className: 'field' }, h('label', null, 'Secret key'), h('div', { className: 'secret-box' }, state.mfaEnrollment.secret)),
      h('div', { className: 'field' }, h('label', null, 'Provisioning URI'), h('div', { className: 'secret-box small' }, state.mfaEnrollment.provisioningUri)),
      h('div', { className: 'actions-row' },
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => copyText(state.mfaEnrollment.secret, 'Secret copied') }, 'Copy Secret'),
        h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => copyText(state.mfaEnrollment.provisioningUri, 'URI copied') }, 'Copy URI'),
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
            showToast('MFA enabled.', 'ok');
          } catch (err) {
            enrollErr.textContent = err.message;
            enrollErr.style.display = 'block';
          }
        },
      },
        h('div', { className: 'field', style: 'flex:1 1 180px;max-width:240px;' }, h('label', null, '6-digit code'), codeInput),
        h('button', { type: 'submit', className: 'btn btn-primary' }, 'Confirm Enrollment'),
        h('button', { type: 'button', className: 'btn btn-secondary', onClick: () => { state.mfaEnrollment = null; render(); } }, 'Cancel'),
      ),
      enrollErr,
    );
  } else {
    const startPass = h('input', { type: 'password', required: true, placeholder: 'Enter your current password' });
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
      h('p', { style: 'margin:0;' }, 'MFA is not currently enabled for your account. Confirm your password to generate a TOTP secret.'),
      h('div', { className: 'field', style: 'max-width:340px;' }, h('label', null, 'Current password'), startPass),
      enrollErr,
      h('div', null, h('button', { type: 'submit', className: 'btn btn-primary' }, 'Start MFA Enrollment')),
    );
  }

  /* Change Password Form */
  const curPass = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const newPass = h('input', { type: 'password', required: true, minlength: 12, autocomplete: 'new-password' });
  const pwErr = h('div', { className: 'notice error', style: 'display:none;' });
  const pwPanel = h(
    'section',
    { className: 'panel' },
    h('div', { className: 'panel-header' }, h('h2', null, 'Change password')),
    h('div', { className: 'panel-body' },
      h('form', {
        className: 'form-stack',
        onSubmit: async (e) => {
          e.preventDefault();
          pwErr.style.display = 'none';
          try {
            await api('/api/accounts/me/password', { method: 'POST', body: { currentPassword: curPass.value, newPassword: newPass.value } });
            showToast('Password changed. Please sign in again.', 'ok');
            state.session = null;
            syncSessionTiming(null);
            render();
          } catch (err) {
            pwErr.textContent = err.message;
            pwErr.style.display = 'block';
          }
        },
      },
        h('div', { className: 'field' }, h('label', null, 'Current password'), curPass),
        h('div', { className: 'field' }, h('label', null, 'New password'), newPass, h('div', { className: 'hint' }, '12+ characters with upper, lower, and numeric characters. Changing password signs out all sessions.')),
        pwErr,
        h('div', null, h('button', { type: 'submit', className: 'btn btn-secondary' }, 'Update Password')),
      ),
    ),
  );

  /* MFA Policies (Admin only) */
  const policyPanel = policy ? h(
    'section',
    { className: 'panel' },
    h('div', { className: 'panel-header' }, h('h2', null, 'MFA enforcement policies')),
    h('div', { className: 'quick-list' },
      h('div', { className: 'quick-row' },
        h('div', null,
          h('div', { className: 'quick-title' }, 'Company-wide mandatory MFA'),
          h('div', { className: 'quick-desc' }, 'All active members must enroll before this policy can be activated.'),
        ),
        h('button', {
          type: 'button',
          className: `btn btn-sm ${policy.companyRequired ? 'btn-danger' : 'btn-primary'}`,
          onClick: async () => {
            try {
              await api('/api/rbac/security/mfa/company-policy', { method: 'PATCH', body: { required: !policy.companyRequired } });
              showToast('Company MFA policy updated.', 'ok');
              state.session = await api('/api/auth/me');
              await loadPageData('security');
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        }, policy.companyRequired ? 'Disable Requirement' : 'Require MFA'),
      ),
      ...policy.rolePolicies.map((rp) =>
        h('div', { className: 'quick-row' },
          h('div', null,
            h('div', { className: 'quick-title' }, `Role: ${rp.name}`),
            h('div', { className: 'quick-desc' }, rp.mfaRequired ? 'MFA mandatory for assigned users.' : 'MFA optional for assigned users.'),
          ),
          h('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: async () => {
              try {
                await api(`/api/rbac/security/mfa/roles/${rp.id}`, { method: 'PATCH', body: { required: !rp.mfaRequired } });
                showToast(`Updated MFA policy for ${rp.name}.`, 'ok');
                await loadPageData('security');
              } catch (err) {
                showToast(err.message, 'error');
              }
            },
          }, rp.mfaRequired ? 'Set Optional' : 'Set Required'),
        ),
      ),
    ),
  ) : null;

  const revokeSession = async (sessionId) => {
    try {
      await api(`/api/auth/sessions/${sessionId}/revoke`, { method: 'POST' });
      showToast('Session revoked.', 'ok');
      await loadPageData('security');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return h(
    'div',
    { className: 'content' },
    h('div', { className: 'page-header' },
      h('div', null, h('h1', null, 'Security & MFA'), h('p', null, 'Protect your account with TOTP authentication, manage active sessions, and govern company MFA policies.')),
    ),
    h('section', { className: 'panel' },
      h('div', { className: 'panel-header' }, h('h2', null, 'Multi-factor authentication (TOTP)')),
      state.loading.security && !mfa ? renderSkeleton(3) : h('div', { className: 'panel-body' }, mfaSectionBody),
    ),
    h('div', { className: 'grid-2' },
      pwPanel,
      h('section', { className: 'panel' },
        h('div', { className: 'panel-header' },
          h('div', null,
            h('h2', null, 'Active sessions'),
            state.sessionTiming ? h('div', { className: 'meta-line', style: 'margin-top:2px;' },
              `Idle window: ${Math.round(state.sessionTiming.idleTimeoutSeconds / 60)}m · Token expires in `,
              h('span', { id: 'sec-session-countdown', className: 'mono tabular' }, fmtCountdown(Math.max(0, state.sessionTiming.expiresAtMs - (Date.now() + state.sessionTiming.clockOffsetMs)))),
            ) : null,
          ),
          h('div', { className: 'actions-row' },
            (state.sessionTiming && state.sessionTiming.maxExpiresAtMs - state.sessionTiming.expiresAtMs > 1000) ? h('button', {
              id: 'sec-extend-btn',
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: extendCurrentSession,
            }, 'Extend Token') : null,
            sessions.length > 1 ? h('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => confirmAction({
                title: 'Revoke other sessions',
                message: 'Sign out every other active session for your account in this company?',
                confirmLabel: 'Revoke Others',
                onConfirm: async () => {
                  const res = await api('/api/auth/sessions/revoke-others', { method: 'POST' });
                  showToast(`Revoked ${res.revokedCount} session(s).`, 'ok');
                  await loadPageData('security');
                },
              }),
            }, 'Revoke Others') : null,
          ),
        ),
        sessions.length
          ? renderResponsiveData(
              h('table', { className: 'data' },
                h('thead', null, h('tr', null, h('th', null, 'Created (UTC)'), h('th', null, 'Expires (UTC)'), h('th', { className: 'num' }, 'Session'))),
                h('tbody', null, ...sessions.map((s) =>
                  h('tr', null,
                    h('td', { className: 'mono small' }, fmtDate(s.createdAt)),
                    h('td', { className: 'mono small muted' }, fmtDate(s.expiresAt)),
                    h('td', { className: 'num nowrap' },
                      s.isCurrent
                        ? h('span', { className: 'state-ok' }, 'Current')
                        : h('button', { type: 'button', className: 'btn-link danger', onClick: () => revokeSession(s.id) }, 'Revoke'),
                    ),
                  ),
                )),
              ),
              sessions.map((s) =>
                h('div', { className: 'mobile-item-card' },
                  h('div', { className: 'mobile-item-head' },
                    h('div', { className: 'mobile-item-title mono small' }, `Created ${fmtDate(s.createdAt)}`),
                    s.isCurrent ? h('span', { className: 'state-ok' }, 'Current') : h('span', { className: 'state-muted' }, 'Active'),
                  ),
                  h('div', { className: 'mobile-item-meta mono small' }, `Expires ${fmtDate(s.expiresAt)} UTC`),
                  !s.isCurrent ? h('div', { className: 'mobile-item-actions' },
                    h('button', { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => revokeSession(s.id) }, 'Revoke Session'),
                  ) : null,
                ),
              ),
            )
          : state.loading.security
            ? renderSkeleton(3)
            : h('div', { className: 'empty-state' }, h('strong', null, 'No active sessions')),
      ),
    ),
    policyPanel,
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
    return h('div', { className: 'content' }, h('div', { className: 'notice warn' }, 'Missing permission: audit.read.'));
  }
  const f = state.auditFilters;
  const audit = state.data.audit || { items: [], total: 0, limit: 25, offset: 0, actions: [] };

  const searchIn = h('input', { type: 'search', placeholder: 'Search action, actor, or metadata…', value: f.search });
  const actionSel = h('select', null,
    h('option', { value: '' }, 'All actions'),
    ...(audit.actions || []).map((act) => h('option', { value: act, selected: act === f.action }, act)),
  );
  const fromIn = h('input', { type: 'date', value: f.from });
  const toIn = h('input', { type: 'date', value: f.to });

  const inspectAudit = (row) => openModal({
    title: row.action,
    body: h('div', { className: 'form-stack' },
      h('div', { className: 'meta-line' }, `${fmtDate(row.createdAt)} UTC · Actor: ${row.actorUsername || 'System'}`),
      h('pre', { className: 'secret-box', style: 'margin:0;white-space:pre-wrap;' }, JSON.stringify(row.metadata, null, 2)),
    ),
    footer: [h('button', { type: 'button', className: 'btn btn-primary', onClick: closeModal }, 'Close')],
  });

  return h(
    'div',
    { className: 'content' },
    h(
      'div',
      { className: 'page-header' },
      h('div', null, h('h1', null, 'Audit Log'), h('p', null, 'Filter and export security, organization, and identity events for the active company.')),
      h('div', { className: 'actions-row' },
        h('a', { href: buildAuditExportUrl('csv'), className: 'btn btn-secondary' }, 'Export CSV'),
        h('a', { href: buildAuditExportUrl('json'), className: 'btn btn-secondary' }, 'Export JSON'),
      ),
    ),
    h('section', { className: 'panel' },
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
        h('div', { className: 'field' }, h('label', null, 'Search'), searchIn),
        h('div', { className: 'field narrow' }, h('label', null, 'Action'), actionSel),
        h('div', { className: 'filter-dates' },
          h('div', { className: 'field narrow' }, h('label', null, 'From'), fromIn),
          h('div', { className: 'field narrow' }, h('label', null, 'To'), toIn),
        ),
        h('div', { className: 'actions-row' },
          h('button', { type: 'submit', className: 'btn btn-primary' }, 'Filter'),
          h('button', {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => {
              state.auditFilters = { search: '', action: '', from: '', to: '', offset: 0, limit: 25 };
              loadPageData('audit');
            },
          }, 'Reset'),
        ),
      ),
      audit.items.length
        ? renderResponsiveData(
            h('table', { className: 'data' },
              h('thead', null, h('tr', null, h('th', null, 'Timestamp (UTC)'), h('th', null, 'Action'), h('th', null, 'Actor'), h('th', null, 'Target'), h('th', { className: 'num' }, 'Metadata'))),
              h('tbody', null, ...audit.items.map((row) =>
                h('tr', null,
                  h('td', { className: 'mono small nowrap' }, fmtDate(row.createdAt)),
                  h('td', { className: 'mono small strong' }, row.action),
                  h('td', null, row.actorUsername || 'System'),
                  h('td', null, row.targetUsername || '—'),
                  h('td', { className: 'num nowrap' }, h('button', { type: 'button', className: 'btn-link', onClick: () => inspectAudit(row) }, 'Inspect')),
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
                  `Actor: ${row.actorUsername || 'System'} · Target: ${row.targetUsername || '—'} · ${fmtDate(row.createdAt).slice(0, 10)}`,
                ),
                h('div', { className: 'mobile-item-actions' },
                  h('button', { type: 'button', className: 'btn btn-secondary btn-sm', onClick: () => inspectAudit(row) }, 'Inspect Metadata'),
                ),
              ),
            ),
          )
        : state.loading.audit
          ? renderSkeleton(5)
          : h('div', { className: 'empty-state' }, h('strong', null, 'No matching audit events'), h('span', null, 'Try widening or resetting your filter criteria.')),
      h('div', { className: 'pagination' },
        h('span', { className: 'tabular' }, audit.total ? `Showing ${audit.offset + 1}–${Math.min(audit.offset + audit.items.length, audit.total)} of ${audit.total}` : '0 events'),
        h('div', { className: 'actions-row' },
          h('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: audit.offset === 0,
            onClick: () => { f.offset = Math.max(0, f.offset - f.limit); loadPageData('audit'); },
          }, 'Previous'),
          h('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            disabled: audit.offset + audit.items.length >= audit.total,
            onClick: () => { f.offset += f.limit; loadPageData('audit'); },
          }, 'Next'),
        ),
      ),
    ),
  );
}

/* Authenticated Shell */
function renderWorkspace() {
  const navItems = [
    { id: 'overview', label: 'Overview', shortLabel: 'Overview' },
    { id: 'organization', label: 'Organization', shortLabel: 'Org' },
    { id: 'users', label: 'Users & Roles', shortLabel: 'Users' },
    { id: 'security', label: 'Security & MFA', shortLabel: 'Security' },
    { id: 'audit', label: 'Audit Log', shortLabel: 'Audit' },
  ];
  const titles = {
    overview: 'Overview',
    organization: 'Organization',
    users: 'Users & Roles',
    security: 'Security & MFA',
    audit: 'Audit Log',
  };

  let mainView;
  if (state.page === 'overview') mainView = renderOverview();
  else if (state.page === 'organization') mainView = renderOrganization();
  else if (state.page === 'users') mainView = renderUsersAndRoles();
  else if (state.page === 'security') mainView = renderSecurity();
  else mainView = renderAudit();

  const companies = state.session.companies || [];
  const buildCompanySwitcher = () => (
    companies.length > 1
      ? h('select', {
          className: 'company-select',
          'aria-label': 'Active company',
          onChange: async (e) => {
            const targetId = e.target.value;
            try {
              await api('/api/auth/switch-company', { method: 'POST', body: { companyId: targetId } });
              state.session = await api('/api/auth/me');
              syncSessionTiming(state.session?.session);
              showToast(`Switched to ${state.session.company?.name || 'selected company'}.`, 'ok');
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
      { className: `sidebar ${state.mobileMenuOpen ? 'open' : ''}`, 'aria-label': 'Workspace sidebar' },
      h(
        'div',
        { className: 'sidebar-head' },
        h('div', { className: 'sidebar-brand' }, 'Momken Financial Core'),
        h('button', {
          type: 'button',
          className: 'sidebar-close',
          'aria-label': 'Close navigation menu',
          onClick: () => { state.mobileMenuOpen = false; render(); },
        }, svgIcon('close')),
      ),
      companies.length > 1 ? h(
        'div',
        { className: 'sidebar-company-box' },
        h('span', { className: 'sidebar-company-label' }, 'Active company'),
        buildCompanySwitcher(),
      ) : null,
      h(
        'nav',
        { className: 'sidebar-nav', 'aria-label': 'Primary' },
        ...navItems.map((item) =>
          h('button', {
            type: 'button',
            className: `nav-item ${state.page === item.id ? 'active' : ''}`,
            'aria-current': state.page === item.id ? 'page' : null,
            onClick: () => navigate(item.id),
          }, svgIcon(item.id), item.label),
        ),
        h('a', { href: '/api/docs', target: '_blank', rel: 'noopener noreferrer', className: 'nav-item' }, svgIcon('docs'), 'API Reference'),
      ),
      h(
        'div',
        { className: 'sidebar-footer' },
        h('button', {
          type: 'button',
          className: 'nav-item',
          onClick: () => signOutCurrentSession(''),
        }, svgIcon('logout'), 'Sign Out'),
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
            'aria-label': 'Open navigation menu',
            'aria-expanded': state.mobileMenuOpen ? 'true' : 'false',
            onClick: () => { state.mobileMenuOpen = !state.mobileMenuOpen; render(); },
          }, svgIcon('menu')),
          h('div', { className: 'breadcrumbs' },
            h('span', { className: 'breadcrumbs-prefix' }, 'Administration / '),
            h('strong', null, titles[state.page]),
          ),
        ),
        h(
          'div',
          { className: 'topbar-right' },
          companies.length > 1 ? h('div', { className: 'topbar-company-wrap' }, buildCompanySwitcher()) : null,
          h('span', { className: 'user-meta' }, state.session.user.username),
        ),
      ),
      h('div', { id: 'session-banner-slot', className: 'session-banner-slot' }),
      h('main', null, mainView),
    ),
    h(
      'nav',
      { className: 'bottom-tabs', 'aria-label': 'Quick navigation' },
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
  if (!state.boot) {
    appRoot.replaceChildren(
      h('div', { className: 'boot-loader' },
        h('div', { className: 'boot-title' }, 'Momken Financial Core'),
        h('div', { className: 'boot-sub' }, 'Loading installation status…'),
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
  try {
    await ensureCsrf();
    await loadBootstrapAndSession();
    render();
    if (state.session) await loadPageData('overview');
  } catch (err) {
    appRoot.replaceChildren(
      h('div', { className: 'boot-loader' },
        h('div', { className: 'boot-title' }, 'Unable to reach API'),
        h('div', { className: 'boot-sub' }, err.message),
        h('button', { type: 'button', className: 'btn btn-primary', style: 'margin-top:12px;', onClick: init }, 'Retry'),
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
