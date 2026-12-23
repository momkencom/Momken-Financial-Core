import { ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { promisify } from 'node:util';
import { assertTotpEncryptionKey, decryptTotpSecret, encryptTotpSecret, generateTotpSecret, verifyTotp } from './totp';
import { DatabaseService } from '../database/database.service';
import { readCookie } from '../common/cookies';
const scrypt = promisify(scryptCallback);
const DEFAULT_IDLE_SECONDS = 15 * 60;
const MIN_IDLE_SECONDS = 60;
const MAX_SESSION_SECONDS = 12 * 60 * 60;
const LOCKOUT_THRESHOLD = 5, LOCKOUT_MS = 15 * 60 * 1000;
const COOKIE_NAME = '__Host-MFC.Auth', CSRF_COOKIE_NAME = '__Host-MFC.CSRF';
const DUMMY_SALT = Buffer.from('mfc-auth-dummy-salt-2026'), DUMMY_HASH = Buffer.from('6a'.repeat(64), 'hex');
export interface LoginInput { installationId: string; companyId: string; username: string; password: string; totpCode?: string; recoveryCode?: string }
export interface AuthenticatedSession { installationId: string; companyId: string; userId: string; username: string; sessionId: string }
export interface SessionTiming { id: string; createdAt: string; expiresAt: string; maxExpiresAt: string; idleTimeoutSeconds: number; idleWarningSeconds: number; serverNow: string }
interface CookiePayload { v: 1; i: string; c: string; u: string; t: string }

@Injectable()
export class AuthService {
  constructor(private readonly database: DatabaseService) {}
  private get signingSecret(): string { return process.env.MFC_COOKIE_SIGNING_SECRET ?? ''; }
  private get tables(): any { return this.database.schema; }

  getSessionTimeoutConfig(): { idleTimeoutSeconds: number; idleWarningSeconds: number; maxSessionSeconds: number } {
    const raw = Number(process.env.MFC_SESSION_IDLE_SECONDS);
    const idleTimeoutSeconds = Number.isFinite(raw) && raw >= MIN_IDLE_SECONDS
      ? Math.min(Math.floor(raw), MAX_SESSION_SECONDS)
      : DEFAULT_IDLE_SECONDS;
    const idleWarningSeconds = Math.min(120, Math.max(15, Math.floor(idleTimeoutSeconds / 3)));
    return { idleTimeoutSeconds, idleWarningSeconds, maxSessionSeconds: MAX_SESSION_SECONDS };
  }

  private buildSessionTiming(session: { id: string; createdAt: Date; expiresAt: Date }, now = new Date()): SessionTiming {
    const { idleTimeoutSeconds, idleWarningSeconds, maxSessionSeconds } = this.getSessionTimeoutConfig();
    const maxExpiresAt = new Date(session.createdAt.getTime() + maxSessionSeconds * 1000);
    return {
      id: session.id,
      createdAt: session.createdAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      maxExpiresAt: maxExpiresAt.toISOString(),
      idleTimeoutSeconds,
      idleWarningSeconds,
      serverNow: now.toISOString(),
    };
  }

  async login(input: LoginInput, clientIp = 'unknown'): Promise<{ cookieValue: string; user: { id: string; username: string }; expiresAt: Date; session: SessionTiming }> {
    this.assertSigningSecret(); await this.consumeIpAttempt(input, clientIp);
    const username = input.username.trim();
    if (!username || username.length > 120 || input.password.length > 256) throw new UnauthorizedException('Invalid credentials.');
    const { idleTimeoutSeconds } = this.getSessionTimeoutConfig();
    const result = await this.database.withTenantScope(input, async (tx) => {
      const t = this.tables;
      const [user] = await tx.select().from(t.users).where(and(eq(t.users.installationId, input.installationId), eq(t.users.normalizedUsername, username.toUpperCase()))).limit(1);
      const validPassword = await this.verifyPassword(input.password, user?.passwordHash), now = new Date();
      const [membership] = user ? await tx.select().from(t.memberships).where(and(eq(t.memberships.installationId, input.installationId), eq(t.memberships.companyId, input.companyId), eq(t.memberships.userId, user.id), eq(t.memberships.isActive, true))).limit(1) : [];
      if (!user || !user.isActive || !membership || (user.lockedUntil && user.lockedUntil > now) || !validPassword) {
        if (user && user.isActive && membership && (!user.lockedUntil || user.lockedUntil <= now) && !validPassword) await this.recordFailedLogin(tx, user, now);
        return { authenticated: false as const };
      }
      const [company] = await tx.select({ mfaRequired: t.companies.mfaRequired }).from(t.companies).where(and(eq(t.companies.id, input.companyId), eq(t.companies.installationId, input.installationId))).limit(1);
      const roles = await tx.select({ mfaRequired: t.roles.mfaRequired }).from(t.membershipRoles).innerJoin(t.roles, and(eq(t.membershipRoles.roleId, t.roles.id), eq(t.membershipRoles.installationId, t.roles.installationId), eq(t.membershipRoles.companyId, t.roles.companyId))).where(and(eq(t.membershipRoles.installationId, input.installationId), eq(t.membershipRoles.companyId, input.companyId), eq(t.membershipRoles.membershipId, membership.id)));
      if ((company?.mfaRequired || roles.some((r: any) => r.mfaRequired)) && !user.mfaEnabled) return { authenticated: false as const };
      if (user.mfaEnabled && !(await this.verifyLoginMfa(tx, user, input, now))) { await this.recordFailedLogin(tx, user, now); return { authenticated: false as const }; }
      await tx.update(t.users).set({ failedLoginCount: 0, lockedUntil: null }).where(and(eq(t.users.id, user.id), eq(t.users.installationId, input.installationId)));
      const rawToken = randomBytes(32).toString('base64url'), expiresAt = new Date(now.getTime() + idleTimeoutSeconds * 1000);
      const [createdSession] = await tx.insert(t.sessions).values({ installationId: input.installationId, companyId: input.companyId, userId: user.id, tokenHash: this.hash(rawToken), sessionVersion: user.sessionVersion ?? 0, expiresAt }).returning({ id: t.sessions.id, createdAt: t.sessions.createdAt, expiresAt: t.sessions.expiresAt });
      return {
        authenticated: true as const,
        cookieValue: this.signPayload({ v: 1, i: input.installationId, c: input.companyId, u: user.id, t: rawToken }),
        user: { id: user.id, username: user.username },
        expiresAt,
        session: this.buildSessionTiming(createdSession, now),
      };
    });
    if (!result.authenticated) throw new UnauthorizedException('Invalid credentials.');
    return { cookieValue: result.cookieValue, user: result.user, expiresAt: result.expiresAt, session: result.session };
  }

  async authenticate(cookieValue: string | undefined): Promise<AuthenticatedSession> {
    this.assertSigningSecret(); const p = this.readPayload(cookieValue), t = this.tables;
    return this.database.withTenantScope({ installationId: p.i, companyId: p.c }, async (tx) => {
      const [row] = await tx.select({ session: t.sessions, username: t.users.username, version: t.users.sessionVersion }).from(t.sessions).innerJoin(t.users, and(eq(t.sessions.userId, t.users.id), eq(t.sessions.installationId, t.users.installationId))).where(and(eq(t.sessions.installationId, p.i), eq(t.sessions.companyId, p.c), eq(t.sessions.userId, p.u), eq(t.sessions.tokenHash, this.hash(p.t)), isNull(t.sessions.revokedAt), gt(t.sessions.expiresAt, new Date()), eq(t.users.isActive, true))).limit(1);
      if (!row || row.session.sessionVersion !== row.version) throw new UnauthorizedException('Session is invalid or expired.');
      const [m] = await tx.select({ id: t.memberships.id }).from(t.memberships).where(and(eq(t.memberships.installationId, p.i), eq(t.memberships.companyId, p.c), eq(t.memberships.userId, p.u), eq(t.memberships.isActive, true))).limit(1);
      if (!m) throw new UnauthorizedException('Session is invalid or expired.');
      return { installationId: p.i, companyId: p.c, userId: p.u, username: row.username, sessionId: row.session.id };
    });
  }

  async logout(s: AuthenticatedSession): Promise<void> { const t = this.tables; await this.database.withTenantScope(s, async (tx) => { await tx.update(t.sessions).set({ revokedAt: new Date() }).where(and(eq(t.sessions.id, s.sessionId), eq(t.sessions.installationId, s.installationId), eq(t.sessions.companyId, s.companyId), eq(t.sessions.userId, s.userId), isNull(t.sessions.revokedAt))); }); }
  async getSessionContext(a: AuthenticatedSession) {
    const t = this.tables;
    return this.database.withTenantScope(a, async (tx) => {
      const [installation] = await tx.select({ id: t.installations.id, name: t.installations.name }).from(t.installations).where(eq(t.installations.id, a.installationId)).limit(1);
      const [company] = await tx.select({ id: t.companies.id, code: t.companies.code, name: t.companies.name, mfaRequired: t.companies.mfaRequired }).from(t.companies).where(and(eq(t.companies.id, a.companyId), eq(t.companies.installationId, a.installationId))).limit(1);
      const companies = await tx.select({ id: t.companies.id, code: t.companies.code, name: t.companies.name, isActive: t.companies.isActive }).from(t.memberships).innerJoin(t.companies, and(eq(t.companies.id, t.memberships.companyId), eq(t.companies.installationId, t.memberships.installationId))).where(and(eq(t.memberships.installationId, a.installationId), eq(t.memberships.userId, a.userId), eq(t.memberships.isActive, true), eq(t.companies.isActive, true))).orderBy(t.companies.code);
      const roles = await tx.select({ id: t.roles.id, name: t.roles.name, isSystem: t.roles.isSystem }).from(t.memberships).innerJoin(t.membershipRoles, and(eq(t.membershipRoles.membershipId, t.memberships.id), eq(t.membershipRoles.installationId, t.memberships.installationId), eq(t.membershipRoles.companyId, t.memberships.companyId))).innerJoin(t.roles, and(eq(t.roles.id, t.membershipRoles.roleId), eq(t.roles.installationId, t.membershipRoles.installationId), eq(t.roles.companyId, t.membershipRoles.companyId))).where(and(eq(t.memberships.installationId, a.installationId), eq(t.memberships.companyId, a.companyId), eq(t.memberships.userId, a.userId), eq(t.memberships.isActive, true)));
      const permRows = await tx.select({ code: t.rolePermissions.permissionCode }).from(t.memberships).innerJoin(t.membershipRoles, and(eq(t.membershipRoles.membershipId, t.memberships.id), eq(t.membershipRoles.installationId, t.memberships.installationId), eq(t.membershipRoles.companyId, t.memberships.companyId))).innerJoin(t.rolePermissions, and(eq(t.rolePermissions.roleId, t.membershipRoles.roleId), eq(t.rolePermissions.installationId, t.membershipRoles.installationId), eq(t.rolePermissions.companyId, t.membershipRoles.companyId))).where(and(eq(t.memberships.installationId, a.installationId), eq(t.memberships.companyId, a.companyId), eq(t.memberships.userId, a.userId), eq(t.memberships.isActive, true)));
      const permissions = Array.from(new Set<string>(permRows.map((p: any) => p.code))).sort();
      const [user] = await tx.select({ mfaEnabled: t.users.mfaEnabled }).from(t.users).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))).limit(1);
      const [currentSession] = await tx.select({ id: t.sessions.id, createdAt: t.sessions.createdAt, expiresAt: t.sessions.expiresAt }).from(t.sessions).where(and(eq(t.sessions.id, a.sessionId), eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId))).limit(1);
      return {
        user: { id: a.userId, username: a.username, mfaEnabled: Boolean(user?.mfaEnabled) },
        installationId: a.installationId,
        companyId: a.companyId,
        installation: installation ?? { id: a.installationId, name: '' },
        company: company ?? null,
        companies,
        roles,
        permissions,
        isAdministrator: roles.some((r: any) => Boolean(r.isSystem)),
        session: currentSession ? this.buildSessionTiming(currentSession) : null,
      };
    });
  }
  async extendSession(a: AuthenticatedSession, cookieValue?: string): Promise<{ cookieValue: string; expiresAt: Date; session: SessionTiming }> {
    this.assertSigningSecret();
    const t = this.tables;
    const { idleTimeoutSeconds, maxSessionSeconds } = this.getSessionTimeoutConfig();
    const expectedTokenHash = cookieValue ? this.hash(this.readPayload(cookieValue).t) : null;
    return this.database.withTenantScope(a, async (tx) => {
      const now = new Date();
      const [row] = await tx
        .select({ session: t.sessions, version: t.users.sessionVersion, userActive: t.users.isActive })
        .from(t.sessions)
        .innerJoin(t.users, and(eq(t.sessions.userId, t.users.id), eq(t.sessions.installationId, t.users.installationId)))
        .where(and(eq(t.sessions.id, a.sessionId), eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId), isNull(t.sessions.revokedAt), gt(t.sessions.expiresAt, now)))
        .limit(1);
      if (!row || !row.userActive || row.session.sessionVersion !== row.version) {
        throw new UnauthorizedException('Session is invalid or expired.');
      }
      if (expectedTokenHash && row.session.tokenHash !== expectedTokenHash) {
        throw new UnauthorizedException('Session token has already been rotated or revoked.');
      }
      const [membership] = await tx
        .select({ id: t.memberships.id })
        .from(t.memberships)
        .where(and(eq(t.memberships.installationId, a.installationId), eq(t.memberships.companyId, a.companyId), eq(t.memberships.userId, a.userId), eq(t.memberships.isActive, true)))
        .limit(1);
      if (!membership) throw new UnauthorizedException('Session is invalid or expired.');

      const maxExpiresAt = new Date(row.session.createdAt.getTime() + maxSessionSeconds * 1000);
      if (maxExpiresAt <= now) {
        throw new UnauthorizedException('Maximum session lifetime reached. Please sign in again.');
      }
      const nextExpiresAt = new Date(Math.min(now.getTime() + idleTimeoutSeconds * 1000, maxExpiresAt.getTime()));
      const rawToken = randomBytes(32).toString('base64url');
      const whereClause = expectedTokenHash
        ? and(eq(t.sessions.id, a.sessionId), eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId), eq(t.sessions.tokenHash, expectedTokenHash), isNull(t.sessions.revokedAt))
        : and(eq(t.sessions.id, a.sessionId), eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId), isNull(t.sessions.revokedAt));
      const [updated] = await tx
        .update(t.sessions)
        .set({ tokenHash: this.hash(rawToken), expiresAt: nextExpiresAt })
        .where(whereClause)
        .returning({ id: t.sessions.id, createdAt: t.sessions.createdAt, expiresAt: t.sessions.expiresAt });
      if (!updated) throw new UnauthorizedException('Session is invalid or expired.');

      await this.audit(tx, a, 'auth.session.extended', { sessionId: a.sessionId, expiresAt: nextExpiresAt.toISOString() });
      return {
        cookieValue: this.signPayload({ v: 1, i: a.installationId, c: a.companyId, u: a.userId, t: rawToken }),
        expiresAt: nextExpiresAt,
        session: this.buildSessionTiming(updated, now),
      };
    });
  }
  async switchCompany(a: AuthenticatedSession, targetCompanyId: string): Promise<{ cookieValue: string; user: { id: string; username: string }; companyId: string; expiresAt: Date; session: SessionTiming }> {
    this.assertSigningSecret();
    const t = this.tables;
    const { idleTimeoutSeconds } = this.getSessionTimeoutConfig();
    return this.database.withTenantScope({ installationId: a.installationId, companyId: targetCompanyId }, async (tx) => {
      const [company] = await tx.select({ id: t.companies.id, isActive: t.companies.isActive, mfaRequired: t.companies.mfaRequired }).from(t.companies).where(and(eq(t.companies.id, targetCompanyId), eq(t.companies.installationId, a.installationId))).limit(1);
      if (!company || !company.isActive) throw new NotFoundException('Target company is unavailable.');
      const [user] = await tx.select({ id: t.users.id, username: t.users.username, isActive: t.users.isActive, mfaEnabled: t.users.mfaEnabled, sessionVersion: t.users.sessionVersion }).from(t.users).where(and(eq(t.users.id, a.userId), eq(t.users.installationId, a.installationId))).limit(1);
      if (!user || !user.isActive) throw new UnauthorizedException('Account is unavailable.');
      const [membership] = await tx.select({ id: t.memberships.id }).from(t.memberships).where(and(eq(t.memberships.installationId, a.installationId), eq(t.memberships.companyId, targetCompanyId), eq(t.memberships.userId, a.userId), eq(t.memberships.isActive, true))).limit(1);
      if (!membership) throw new ForbiddenException('You do not have an active membership in the target company.');
      const roles = await tx.select({ mfaRequired: t.roles.mfaRequired }).from(t.membershipRoles).innerJoin(t.roles, and(eq(t.membershipRoles.roleId, t.roles.id), eq(t.membershipRoles.installationId, t.roles.installationId), eq(t.membershipRoles.companyId, t.roles.companyId))).where(and(eq(t.membershipRoles.installationId, a.installationId), eq(t.membershipRoles.companyId, targetCompanyId), eq(t.membershipRoles.membershipId, membership.id)));
      if ((company.mfaRequired || roles.some((r: any) => r.mfaRequired)) && !user.mfaEnabled) throw new ForbiddenException('Enroll in MFA before switching into this company.');
      const now = new Date();
      const rawToken = randomBytes(32).toString('base64url'), expiresAt = new Date(now.getTime() + idleTimeoutSeconds * 1000);
      const [createdSession] = await tx.insert(t.sessions).values({ installationId: a.installationId, companyId: targetCompanyId, userId: user.id, tokenHash: this.hash(rawToken), sessionVersion: user.sessionVersion ?? 0, expiresAt }).returning({ id: t.sessions.id, createdAt: t.sessions.createdAt, expiresAt: t.sessions.expiresAt });
      await this.audit(tx, { ...a, companyId: targetCompanyId }, 'auth.company.switched', { fromCompanyId: a.companyId, toCompanyId: targetCompanyId });
      return { cookieValue: this.signPayload({ v: 1, i: a.installationId, c: targetCompanyId, u: user.id, t: rawToken }), user: { id: user.id, username: user.username }, companyId: targetCompanyId, expiresAt, session: this.buildSessionTiming(createdSession, now) };
    });
  }
  async listSessions(a: AuthenticatedSession): Promise<Array<{ id: string; createdAt: Date; expiresAt: Date; isCurrent: boolean }>> {
    const t = this.tables; return this.database.withTenantScope(a, async (tx) => (await tx.select({ id: t.sessions.id, createdAt: t.sessions.createdAt, expiresAt: t.sessions.expiresAt }).from(t.sessions).where(and(eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId), isNull(t.sessions.revokedAt), gt(t.sessions.expiresAt, new Date()))).orderBy(desc(t.sessions.createdAt)).limit(100)).map((r: any) => ({ ...r, isCurrent: r.id === a.sessionId })));
  }
  async revokeSession(a: AuthenticatedSession, sessionId: string): Promise<void> {
    if (sessionId === a.sessionId) throw new ForbiddenException('Use logout to end the current session.'); const t = this.tables;
    await this.database.withTenantScope(a, async (tx) => { const rows = await tx.update(t.sessions).set({ revokedAt: new Date() }).where(and(eq(t.sessions.id, sessionId), eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId), isNull(t.sessions.revokedAt))).returning({ id: t.sessions.id }); if (rows.length !== 1) throw new NotFoundException('Active session not found.'); await this.audit(tx, a, 'auth.session.revoked', { sessionId }); });
  }
  async revokeOtherSessions(a: AuthenticatedSession): Promise<{ revokedCount: number }> {
    const t = this.tables; return this.database.withTenantScope(a, async (tx) => { const rows = await tx.update(t.sessions).set({ revokedAt: new Date() }).where(and(eq(t.sessions.installationId, a.installationId), eq(t.sessions.companyId, a.companyId), eq(t.sessions.userId, a.userId), ne(t.sessions.id, a.sessionId), isNull(t.sessions.revokedAt))).returning({ id: t.sessions.id }); await this.audit(tx, a, 'auth.sessions.others_revoked', { revokedCount: rows.length }); return { revokedCount: rows.length }; });
  }

  async getMfaStatus(a: AuthenticatedSession): Promise<{ enabled: boolean; remainingRecoveryCodes: number }> {
    const t = this.tables; return this.database.withTenantScope(a, async (tx) => { const [u] = await tx.select({ mfaEnabled: t.users.mfaEnabled }).from(t.users).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))).limit(1); if (!u) throw new UnauthorizedException(); const codes = u.mfaEnabled ? await tx.select({ id: t.mfaRecoveryCodes.id }).from(t.mfaRecoveryCodes).where(and(eq(t.mfaRecoveryCodes.installationId, a.installationId), eq(t.mfaRecoveryCodes.userId, a.userId), isNull(t.mfaRecoveryCodes.usedAt))) : []; return { enabled: u.mfaEnabled, remainingRecoveryCodes: codes.length }; });
  }
  async regenerateRecoveryCodes(a: AuthenticatedSession, password: string, credentials: { totpCode?: string; recoveryCode?: string }): Promise<{ recoveryCodes: string[] }> {
    const t = this.tables; const recoveryCodes = await this.database.withTenantScope(a, async (tx) => {
      const [u] = await tx.select().from(t.users).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))).limit(1);
      if (!u?.mfaEnabled || !u.mfaSecretEncrypted || !(await this.verifyPassword(password, u.passwordHash))) throw new UnauthorizedException('Invalid credentials.');
      const now = new Date(); await this.verifyMfaCredential(tx, a, u, credentials, now);
      await tx.update(t.mfaRecoveryCodes).set({ usedAt: now }).where(and(eq(t.mfaRecoveryCodes.installationId, a.installationId), eq(t.mfaRecoveryCodes.userId, a.userId), isNull(t.mfaRecoveryCodes.usedAt)));
      const codes = this.newRecoveryCodes(); await tx.insert(t.mfaRecoveryCodes).values(codes.map((code) => ({ installationId: a.installationId, userId: a.userId, codeHash: this.hashRecoveryCode(code) })));
      await this.audit(tx, a, 'auth.mfa.recovery_codes_regenerated', { recoveryCodeCount: codes.length }); return codes;
    }); return { recoveryCodes };
  }

  async disableMfa(a: AuthenticatedSession, password: string, credentials: { totpCode?: string; recoveryCode?: string }): Promise<{ disabled: true }> {
    const t = this.tables; await this.database.withTenantScope(a, async (tx) => {
      const [u] = await tx.select().from(t.users).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))).limit(1);
      const [company] = await tx.select({ mfaRequired: t.companies.mfaRequired }).from(t.companies).where(and(eq(t.companies.installationId, a.installationId), eq(t.companies.id, a.companyId))).limit(1);
      const roles = await tx.select({ mfaRequired: t.roles.mfaRequired }).from(t.membershipRoles).innerJoin(t.roles, and(eq(t.membershipRoles.roleId, t.roles.id), eq(t.membershipRoles.installationId, t.roles.installationId), eq(t.membershipRoles.companyId, t.roles.companyId))).innerJoin(t.memberships, and(eq(t.membershipRoles.membershipId, t.memberships.id), eq(t.membershipRoles.installationId, t.memberships.installationId), eq(t.membershipRoles.companyId, t.memberships.companyId))).where(and(eq(t.memberships.installationId, a.installationId), eq(t.memberships.companyId, a.companyId), eq(t.memberships.userId, a.userId), eq(t.memberships.isActive, true)));
      if (company?.mfaRequired || roles.some((r: any) => r.mfaRequired)) throw new ForbiddenException('MFA cannot be disabled while a company or assigned role requires it.');
      if (!u?.mfaEnabled || !u.mfaSecretEncrypted || !(await this.verifyPassword(password, u.passwordHash))) throw new UnauthorizedException('Invalid credentials.');
      const now = new Date(); await this.verifyMfaCredential(tx, a, u, credentials, now);
      await tx.update(t.users).set({ mfaEnabled: false, mfaSecretEncrypted: null, mfaPendingSecretEncrypted: null, mfaPendingExpiresAt: null, mfaLastTotpStep: null, sessionVersion: sql`${t.users.sessionVersion} + 1` }).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId)));
      await tx.update(t.mfaRecoveryCodes).set({ usedAt: now }).where(and(eq(t.mfaRecoveryCodes.installationId, a.installationId), eq(t.mfaRecoveryCodes.userId, a.userId), isNull(t.mfaRecoveryCodes.usedAt)));
      await this.audit(tx, a, 'auth.mfa.disabled', {});
    }); return { disabled: true };
  }

  async startMfaEnrollment(a: AuthenticatedSession, password: string): Promise<{ secret: string; provisioningUri: string; expiresAt: Date }> {
    const t = this.tables, secret = generateTotpSecret(), encrypted = encryptTotpSecret(secret, this.mfaEncryptionKey), expiresAt = new Date(Date.now() + 600000);
    await this.database.withTenantScope(a, async (tx) => { const [u] = await tx.select({ mfaEnabled: t.users.mfaEnabled, passwordHash: t.users.passwordHash }).from(t.users).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))).limit(1); if (!u || u.mfaEnabled) throw new ForbiddenException('MFA is already enabled or the account is unavailable.'); if (!(await this.verifyPassword(password, u.passwordHash))) throw new UnauthorizedException('Invalid credentials.'); await tx.update(t.users).set({ mfaPendingSecretEncrypted: encrypted, mfaPendingExpiresAt: expiresAt }).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))); await this.audit(tx, a, 'auth.mfa.enrollment_started', {}); });
    const label = encodeURIComponent(`Momken Financial Core:${a.username}`), issuer = encodeURIComponent('Momken Financial Core');
    return { secret, provisioningUri: `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`, expiresAt };
  }

  async confirmMfaEnrollment(a: AuthenticatedSession, code: string): Promise<{ enabled: true; recoveryCodes: string[] }> {
    const t = this.tables; const recoveryCodes = await this.database.withTenantScope(a, async (tx) => {
      const [u] = await tx.select().from(t.users).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId))).limit(1), now = new Date();
      if (!u || u.mfaEnabled || !u.mfaPendingSecretEncrypted || !u.mfaPendingExpiresAt || u.mfaPendingExpiresAt <= now) throw new ForbiddenException('MFA enrollment is missing or expired. Start enrollment again.');
      const secret = decryptTotpSecret(u.mfaPendingSecretEncrypted, this.mfaEncryptionKey), step = verifyTotp(secret, code);
      if (step === null) throw new UnauthorizedException('Invalid MFA verification code.');
      const changed = await tx.update(t.users).set({ mfaEnabled: true, mfaSecretEncrypted: u.mfaPendingSecretEncrypted, mfaPendingSecretEncrypted: null, mfaPendingExpiresAt: null, mfaLastTotpStep: step, sessionVersion: sql`${t.users.sessionVersion} + 1` }).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId), eq(t.users.mfaEnabled, false), eq(t.users.mfaPendingSecretEncrypted, u.mfaPendingSecretEncrypted), gt(t.users.mfaPendingExpiresAt, now))).returning({ id: t.users.id });
      if (changed.length !== 1) throw new ForbiddenException('MFA enrollment expired or was already completed.');
      const codes = this.newRecoveryCodes(); await tx.insert(t.mfaRecoveryCodes).values(codes.map((recoveryCode) => ({ installationId: a.installationId, userId: a.userId, codeHash: this.hashRecoveryCode(recoveryCode) }))); await this.audit(tx, a, 'auth.mfa.enabled', { recoveryCodeCount: codes.length }); return codes;
    }); return { enabled: true, recoveryCodes };
  }

  private async recordFailedLogin(tx: any, user: any, now: Date): Promise<void> {
    const t = this.tables, [updated] = await tx.update(t.users).set({ failedLoginCount: sql`${t.users.failedLoginCount} + 1` }).where(and(eq(t.users.installationId, user.installationId), eq(t.users.id, user.id))).returning({ failedLoginCount: t.users.failedLoginCount });
    if (updated && updated.failedLoginCount >= LOCKOUT_THRESHOLD) await tx.update(t.users).set({ lockedUntil: new Date(now.getTime() + LOCKOUT_MS) }).where(and(eq(t.users.installationId, user.installationId), eq(t.users.id, user.id)));
  }
  private async verifyMfaCredential(tx: any, a: AuthenticatedSession, u: any, c: { totpCode?: string; recoveryCode?: string }, now: Date): Promise<void> {
    const t = this.tables; if (Boolean(c.totpCode) === Boolean(c.recoveryCode)) throw new UnauthorizedException('Provide exactly one MFA verification or recovery code.');
    if (c.recoveryCode) { const rows = await tx.update(t.mfaRecoveryCodes).set({ usedAt: now }).where(and(eq(t.mfaRecoveryCodes.installationId, a.installationId), eq(t.mfaRecoveryCodes.userId, a.userId), eq(t.mfaRecoveryCodes.codeHash, this.hashRecoveryCode(c.recoveryCode)), isNull(t.mfaRecoveryCodes.usedAt))).returning({ id: t.mfaRecoveryCodes.id }); if (rows.length !== 1) throw new UnauthorizedException('Invalid or already-used recovery code.'); return; }
    if (!u.mfaSecretEncrypted) throw new UnauthorizedException('Invalid MFA verification code.'); const step = verifyTotp(decryptTotpSecret(u.mfaSecretEncrypted, this.mfaEncryptionKey), c.totpCode ?? '', now.getTime()); if (step === null) throw new UnauthorizedException('Invalid MFA verification code.');
    const accepted = await tx.update(t.users).set({ mfaLastTotpStep: step }).where(and(eq(t.users.installationId, a.installationId), eq(t.users.id, a.userId), eq(t.users.mfaEnabled, true), or(isNull(t.users.mfaLastTotpStep), lt(t.users.mfaLastTotpStep, step)))).returning({ id: t.users.id }); if (accepted.length !== 1) throw new UnauthorizedException('Invalid or already-used MFA verification code.');
  }
  private async verifyLoginMfa(tx: any, u: any, input: LoginInput, now: Date): Promise<boolean> { try { await this.verifyMfaCredential(tx, { installationId: input.installationId, companyId: input.companyId, userId: u.id } as AuthenticatedSession, u, { totpCode: input.totpCode, recoveryCode: input.recoveryCode }, now); return true; } catch { return false; } }
  private async audit(tx: any, a: AuthenticatedSession, action: string, metadata: Record<string, unknown>): Promise<void> { const t = this.tables; await tx.insert(t.auditEvents).values({ installationId: a.installationId, companyId: a.companyId, actorUserId: a.userId, targetUserId: a.userId, action, metadata }); }
  private newRecoveryCodes(): string[] { return Array.from({ length: 10 }, () => randomBytes(16).toString('hex').match(/.{1,8}/g)!.join('-')); }
  private get mfaEncryptionKey(): string { const key = process.env.MFC_MFA_ENCRYPTION_KEY ?? ''; assertTotpEncryptionKey(key); return key; }
  private hashRecoveryCode(code: string): string { const normalized = code.replace(/-/g, '').toLowerCase(); return this.hash(/^[0-9a-f]{32}$/.test(normalized) ? normalized : `invalid:${code}`); }
  assertCsrf(cookieToken: string | undefined, headerToken: string | undefined): void { if (!cookieToken || !headerToken || cookieToken.length < 32 || headerToken.length !== cookieToken.length) throw new ForbiddenException('CSRF validation failed.'); const a = Buffer.from(cookieToken), b = Buffer.from(headerToken); if (!timingSafeEqual(a, b)) throw new ForbiddenException('CSRF validation failed.'); }
  private normalizeHostForProtocol(rawHost: string | undefined, protocol: string): string {
    const candidate = rawHost?.split(',')[0]?.trim();
    if (!candidate || /[\s@/\\]/.test(candidate)) return '';
    try {
      return new URL(`${protocol}//${candidate}`).host.toLowerCase();
    } catch {
      return '';
    }
  }
  assertCsrfRequest(request: { headers?: Record<string, string | string[] | undefined> }, headerToken: string | undefined): void {
    const originHeader = request.headers?.origin;
    const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
    if (origin) {
      let originUrl: URL;
      try {
        originUrl = new URL(origin);
      } catch {
        throw new ForbiddenException('CSRF origin validation failed.');
      }
      if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
        throw new ForbiddenException('CSRF origin validation failed.');
      }
      const forwardedHost = request.headers?.['x-forwarded-host'];
      const hostHeader = Array.isArray(forwardedHost) ? forwardedHost[0] : (forwardedHost ?? (Array.isArray(request.headers?.host) ? request.headers?.host[0] : request.headers?.host));
      const allowedHost = this.normalizeHostForProtocol(hostHeader, originUrl.protocol);
      if (!allowedHost || originUrl.host.toLowerCase() !== allowedHost) {
        throw new ForbiddenException('CSRF origin validation failed.');
      }
    }
    const cookieHeader = request.headers?.cookie;
    const rawCookie = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
    this.assertCsrf(readCookie(rawCookie, this.cookieNames().csrf), headerToken);
  }
  createCsrfToken(): string { return randomBytes(32).toString('base64url'); }
  cookieNames(): { session: string; csrf: string } { return { session: COOKIE_NAME, csrf: CSRF_COOKIE_NAME }; }
  sessionCookieOptions(expiresAt: Date): Record<string, unknown> { return { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/', expires: expiresAt }; }
  csrfCookieOptions(): Record<string, unknown> { return { httpOnly: false, secure: true, sameSite: 'none', partitioned: true, path: '/', maxAge: 10 * 60 * 1000 }; }
  clearSessionCookieOptions(): Record<string, unknown> { return { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/', expires: new Date(0) }; }
  private async consumeIpAttempt(scope: { installationId: string; companyId: string }, clientIp: string): Promise<void> {
    const t = this.tables, now = new Date(), resetAt = new Date(now.getTime() + 300000), ipHash = createHmac('sha256', this.signingSecret).update((clientIp || 'unknown').slice(0, 128)).digest('hex');
    const row = await this.database.withTenantScope(scope, async (tx) => {
      const values: any = { installationId: scope.installationId, ipHash, attempts: 1, windowStartedAt: now, resetAt };
      const update: any = { attempts: sql`CASE WHEN ${t.loginRateLimits.resetAt} <= ${now} THEN 1 ELSE ${t.loginRateLimits.attempts} + 1 END`, windowStartedAt: sql`CASE WHEN ${t.loginRateLimits.resetAt} <= ${now} THEN ${now} ELSE ${t.loginRateLimits.windowStartedAt} END`, resetAt: sql`CASE WHEN ${t.loginRateLimits.resetAt} <= ${now} THEN ${resetAt} ELSE ${t.loginRateLimits.resetAt} END` };
      if (this.database.dialect === 'postgresql') { values.updatedAt = now; update.updatedAt = now; }
      const [saved] = await tx.insert(t.loginRateLimits).values(values).onConflictDoUpdate({ target: [t.loginRateLimits.installationId, t.loginRateLimits.ipHash], set: update }).returning({ attempts: t.loginRateLimits.attempts });
      await tx.delete(t.loginRateLimits).where(lt(t.loginRateLimits.resetAt, new Date(now.getTime() - 86400000))); return saved;
    });
    if (!row || row.attempts > 5) throw new HttpException('Too many login attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
  }
  private assertSigningSecret(): void { if (Buffer.byteLength(this.signingSecret, 'utf8') < 32) throw new Error('MFC_COOKIE_SIGNING_SECRET must contain at least 32 bytes.'); }
  private hash(value: string): string { return createHash('sha256').update(value).digest('hex'); }
  private signPayload(payload: CookiePayload): string { const body = Buffer.from(JSON.stringify(payload)).toString('base64url'), signature = createHmac('sha256', this.signingSecret).update(body).digest('base64url'); return `${body}.${signature}`; }
  private readPayload(value: string | undefined): CookiePayload {
    if (!value || value.length > 2048) throw new UnauthorizedException('Authentication required.'); const [body, signature, extra] = value.split('.'); if (!body || !signature || extra !== undefined) throw new UnauthorizedException('Invalid session cookie.');
    const expected = createHmac('sha256', this.signingSecret).update(body).digest(); let actual: Buffer; try { actual = Buffer.from(signature, 'base64url'); } catch { throw new UnauthorizedException('Invalid session cookie.'); }
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException('Invalid session cookie.');
    try { const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as CookiePayload; if (p.v !== 1 || !this.isUuid(p.i) || !this.isUuid(p.c) || !this.isUuid(p.u) || typeof p.t !== 'string' || p.t.length < 32) throw new Error('invalid'); return p; } catch { throw new UnauthorizedException('Invalid session cookie.'); }
  }
  private isUuid(v: unknown): v is string { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v); }
  private async verifyPassword(password: string, encoded: string | null | undefined): Promise<boolean> {
    let salt = DUMMY_SALT, expected = DUMMY_HASH; if (encoded) { const parts = encoded.split('$'); if (parts.length === 3 && parts[0] === 'scrypt' && /^[0-9a-f]{32}$/i.test(parts[1]) && /^[0-9a-f]{128}$/i.test(parts[2])) { salt = Buffer.from(parts[1], 'hex'); expected = Buffer.from(parts[2], 'hex'); } }
    const derived = await scrypt(password, salt, 64) as Buffer, matches = timingSafeEqual(derived, expected); return Boolean(encoded && matches);
  }
}
