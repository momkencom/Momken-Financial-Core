import { randomBytes, scryptSync } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AuthService } from './auth.service';
import { createTotpCode } from './totp';

const installationId = '11111111-1111-4111-8111-111111111111';
const companyId = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';
const password = 'Correct-Horse-Battery-Staple-2026!';
const signingSecret = 'test-cookie-signing-secret-that-is-at-least-32-bytes';
const mfaEncryptionKey = Buffer.alloc(32, 9).toString('base64');
const salt = randomBytes(16);
const passwordHash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;

describe('AuthService (Drizzle + SQLite integration)', () => {
  let database: DatabaseService;
  let service: AuthService;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH, signing: process.env.MFC_COOKIE_SIGNING_SECRET, mfa: process.env.MFC_MFA_ENCRYPTION_KEY };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development'; process.env.MFC_SQLITE_PATH = ':memory:';
    process.env.MFC_COOKIE_SIGNING_SECRET = signingSecret; process.env.MFC_MFA_ENCRYPTION_KEY = mfaEncryptionKey;
    database = new DatabaseService(); await database.onModuleInit(); service = new AuthService(database);
    const t = database.schema as any;
    await database.db.insert(t.installations).values({ id: installationId, name: 'Test Installation' });
    await database.db.insert(t.companies).values({ id: companyId, installationId, code: 'MAIN', name: 'Main Company' });
    await database.db.insert(t.users).values({ id: userId, installationId, username: 'admin', normalizedUsername: 'ADMIN', passwordHash, sessionVersion: 0 });
    await database.db.insert(t.memberships).values({ installationId, companyId, userId });
  });
  afterEach(async () => {
    await database.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
    if (oldEnv.signing === undefined) delete process.env.MFC_COOKIE_SIGNING_SECRET; else process.env.MFC_COOKIE_SIGNING_SECRET = oldEnv.signing;
    if (oldEnv.mfa === undefined) delete process.env.MFC_MFA_ENCRYPTION_KEY; else process.env.MFC_MFA_ENCRYPTION_KEY = oldEnv.mfa;
  });

  it('creates a database-hashed session after validating password and active company membership', async () => {
    const result = await service.login({ installationId, companyId, username: 'admin', password });
    expect(result.user).toEqual({ id: userId, username: 'admin' });
    const t = database.schema as any;
    const [session] = await database.db.select().from(t.sessions);
    expect(session.tokenHash).toHaveLength(64);
    expect(session.tokenHash).not.toBe(result.cookieValue);
    expect(session.expiresAt).toBeInstanceOf(Date);
    expect(result.cookieValue).toContain('.');
  });

  it('persists failed password attempts and locks the account after five failures', async () => {
    for (let i = 0; i < 5; i += 1) await expect(service.login({ installationId, companyId, username: 'admin', password: 'wrong-password' }, `198.51.100.${i + 1}`)).rejects.toBeInstanceOf(UnauthorizedException);
    const t = database.schema as any; const [user] = await database.db.select().from(t.users);
    expect(user.failedLoginCount).toBe(5); expect(user.lockedUntil).toBeInstanceOf(Date);
    await expect(service.login({ installationId, companyId, username: 'admin', password }, '198.51.100.99')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('limits repeated attempts from the same IP using the persistent database counter', async () => {
    for (let i = 0; i < 5; i += 1) await expect(service.login({ installationId, companyId, username: 'admin', password: 'wrong-password' }, '198.51.100.20')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.login({ installationId, companyId, username: 'admin', password }, '198.51.100.20')).rejects.toMatchObject({ status: 429 });
    const t = database.schema as any; const [limit] = await database.db.select().from(t.loginRateLimits);
    expect(limit.attempts).toBe(6); expect(limit.ipHash).not.toContain('198.51.100.20');
  });

  it('authenticates, lists, revokes and rejects revoked sessions', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    expect(actor).toMatchObject({ installationId, companyId, userId, username: 'admin' });
    expect((await service.listSessions(actor))[0].isCurrent).toBe(true);
    await service.logout(actor);
    await expect(service.authenticate(login.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('prevents revoking the current session through the session manager', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    await expect(service.revokeSession(actor, actor.sessionId)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await service.listSessions(actor))).toHaveLength(1);
  });

  it('revokes only other sessions owned by the authenticated user and records an audit event', async () => {
    const first = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(first.cookieValue);
    await service.login({ installationId, companyId, username: 'admin', password }, '198.51.100.33');
    expect(await service.revokeOtherSessions(actor)).toEqual({ revokedCount: 1 });
    expect((await service.listSessions(actor))).toHaveLength(1);
    const t = database.schema as any;
    const events = await database.db.select().from(t.auditEvents);
    expect(events.some((event: any) => event.action === 'auth.sessions.others_revoked')).toBe(true);
  });

  it('rejects invalid cookie signatures before accessing session data', async () => {
    await expect(service.authenticate('tampered.cookie')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('supports MFA enrollment, single-use TOTP and recovery codes', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    const enrollment = await service.startMfaEnrollment(actor, password);
    expect(enrollment.provisioningUri).toContain('otpauth://totp/');
    const confirmed = await service.confirmMfaEnrollment(actor, createTotpCode(enrollment.secret));
    expect(confirmed.enabled).toBe(true); expect(confirmed.recoveryCodes).toHaveLength(10);
    await expect(service.login({ installationId, companyId, username: 'admin', password })).rejects.toBeInstanceOf(UnauthorizedException);
    const authenticated = await service.login({ installationId, companyId, username: 'admin', password, recoveryCode: confirmed.recoveryCodes[0] });
    expect(authenticated.user.id).toBe(userId);
    await expect(service.login({ installationId, companyId, username: 'admin', password, recoveryCode: confirmed.recoveryCodes[0] }, '198.51.100.88')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rotates recovery codes and invalidates prior codes', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    const enrollment = await service.startMfaEnrollment(actor, password);
    const confirmed = await service.confirmMfaEnrollment(actor, createTotpCode(enrollment.secret));
    const rotated = await service.regenerateRecoveryCodes(actor, password, { recoveryCode: confirmed.recoveryCodes[0] });
    expect(rotated.recoveryCodes).toHaveLength(10);
    await expect(service.login({ installationId, companyId, username: 'admin', password, recoveryCode: confirmed.recoveryCodes[1] }, '198.51.100.81')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('allows disabling MFA with a fresh TOTP and revokes existing sessions by version', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    const enrollment = await service.startMfaEnrollment(actor, password);
    const confirmed = await service.confirmMfaEnrollment(actor, createTotpCode(enrollment.secret));
    const second = await service.login({ installationId, companyId, username: 'admin', password, recoveryCode: confirmed.recoveryCodes[0] }, '198.51.100.82');
    const secondActor = await service.authenticate(second.cookieValue);
    const rotated = await service.regenerateRecoveryCodes(secondActor, password, { recoveryCode: confirmed.recoveryCodes[1] });
    await service.disableMfa(secondActor, password, { recoveryCode: rotated.recoveryCodes[0] });
    await expect(service.authenticate(second.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('does not allow disabling MFA while company policy requires it', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    const enrollment = await service.startMfaEnrollment(actor, password);
    await service.confirmMfaEnrollment(actor, createTotpCode(enrollment.secret));
    const t = database.schema as any;
    await database.db.update(t.companies).set({ mfaRequired: true }).where(sql`${t.companies.id} = ${companyId}`);
    const [user] = await database.db.select().from(t.users);
    await expect(service.disableMfa(actor, password, { totpCode: createTotpCode(enrollment.secret) })).rejects.toBeInstanceOf(ForbiddenException);
    expect(user.mfaEnabled).toBe(true);
  });

  it('rejects TOTP replay and rejects CSRF token mismatches', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    const enrollment = await service.startMfaEnrollment(actor, password);
    const code = createTotpCode(enrollment.secret);
    await service.confirmMfaEnrollment(actor, code);
    await expect(service.confirmMfaEnrollment(actor, code)).rejects.toBeInstanceOf(ForbiddenException);
    expect(() => service.assertCsrf('cookie-token', 'different-token')).toThrow(ForbiddenException);
  });

  it('validates CSRF Origin against x-forwarded-host and host while rejecting cross-origin or malformed origins', () => {
    const token = service.createCsrfToken();
    const cookie = `${service.cookieNames().csrf}=${token}`;

    // Proxied Cloud Run request where internal Host differs from public x-forwarded-host
    expect(() =>
      service.assertCsrfRequest(
        {
          headers: {
            host: '127.0.0.1:3001',
            'x-forwarded-host': 'ais-dev-example.europe-west2.run.app, internal-proxy:3000',
            origin: 'https://ais-dev-example.europe-west2.run.app',
            cookie,
          },
        },
        token,
      ),
    ).not.toThrow();

    // Case-insensitive hostname and default HTTPS port normalization
    expect(() =>
      service.assertCsrfRequest(
        {
          headers: {
            host: 'AIS-DEV-EXAMPLE.EUROPE-WEST2.RUN.APP:443',
            origin: 'https://ais-dev-example.europe-west2.run.app',
            cookie,
          },
        },
        token,
      ),
    ).not.toThrow();

    // Rejects cross-origin requests even with a valid double-submit token
    expect(() =>
      service.assertCsrfRequest(
        {
          headers: {
            host: 'ais-dev-example.europe-west2.run.app',
            origin: 'https://evil.example',
            cookie,
          },
        },
        token,
      ),
    ).toThrow('CSRF origin validation failed.');

    // Rejects non-default port mismatch
    expect(() =>
      service.assertCsrfRequest(
        {
          headers: {
            host: 'ais-dev-example.europe-west2.run.app:8443',
            origin: 'https://ais-dev-example.europe-west2.run.app',
            cookie,
          },
        },
        token,
      ),
    ).toThrow('CSRF origin validation failed.');

    // Rejects malformed or opaque origins and missing/injected host headers
    for (const headers of [
      { host: 'ais-dev-example.europe-west2.run.app', origin: 'null', cookie },
      { host: 'ais-dev-example.europe-west2.run.app', origin: 'javascript:alert(1)', cookie },
      { origin: 'https://ais-dev-example.europe-west2.run.app', cookie },
      { host: 'ais-dev-example.europe-west2.run.app@evil.example', origin: 'https://evil.example', cookie },
    ]) {
      expect(() => service.assertCsrfRequest({ headers }, token)).toThrow('CSRF origin validation failed.');
    }

    // Still enforces double-submit cookie/header token match when origin matches
    expect(() =>
      service.assertCsrfRequest(
        {
          headers: {
            host: 'ais-dev-example.europe-west2.run.app',
            origin: 'https://ais-dev-example.europe-west2.run.app',
            cookie,
          },
        },
        'wrong-token-value-that-does-not-match-cookie',
      ),
    ).toThrow('CSRF validation failed.');
  });

  it('rotates session token, extends expiresAt, rejects prior cookie replay, and records audit event', async () => {
    process.env.MFC_SESSION_IDLE_SECONDS = '120';
    try {
      const login = await service.login({ installationId, companyId, username: 'admin', password });
      expect(login.session.idleTimeoutSeconds).toBe(120);
      expect(login.session.idleWarningSeconds).toBe(40);
      const actor = await service.authenticate(login.cookieValue);

      const extended = await service.extendSession(actor, login.cookieValue);
      expect(extended.cookieValue).not.toBe(login.cookieValue);
      expect(extended.expiresAt.getTime()).toBeGreaterThanOrEqual(login.expiresAt.getTime());

      // Prior pre-rotation cookie is immediately rejected on authenticate and extendSession
      await expect(service.authenticate(login.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(service.extendSession(actor, login.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);

      // Rotated cookie authenticates cleanly and audit event is recorded
      const nextActor = await service.authenticate(extended.cookieValue);
      expect(nextActor.sessionId).toBe(actor.sessionId);

      const t = database.schema as any;
      const events = await database.db.select().from(t.auditEvents);
      expect(events.some((event: any) => event.action === 'auth.session.extended')).toBe(true);
    } finally {
      delete process.env.MFC_SESSION_IDLE_SECONDS;
    }
  });

  it('refuses extending a session once the 12-hour maximum lifetime has elapsed', async () => {
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    const actor = await service.authenticate(login.cookieValue);
    const t = database.schema as any;
    const thirteenHoursAgo = new Date(Date.now() - 13 * 60 * 60 * 1000);
    await database.db.update(t.sessions).set({ createdAt: thirteenHoursAgo }).where(sql`${t.sessions.id} = ${actor.sessionId}`);
    await expect(service.extendSession(actor, login.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
