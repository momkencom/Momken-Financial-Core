import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, desc, eq, gt, isNull, inArray } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
const scrypt = promisify(scryptCallback);
const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class AccountsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async invite(actor: AuthenticatedSession, username: string, roleIds: string[]) {
    const normalized = this.normalizeUsername(username);
    if (!Array.isArray(roleIds) || roleIds.length > 100 || new Set(roleIds).size !== roleIds.length) throw new BadRequestException('Role identifiers must be unique and limited to 100.');
    return this.database.withTenantScope(actor, async (tx: any) => {
      const t = this.database.schema as any;
      await this.requirePermission(tx, t, actor, 'users.manage');
      const [existing] = await tx.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.installationId, actor.installationId), eq(t.users.normalizedUsername, normalized))).limit(1);
      if (existing) throw new ConflictException('This username already exists in the installation.');
      const [company] = await tx.select({ mfaRequired: t.companies.mfaRequired }).from(t.companies).where(and(eq(t.companies.id, actor.companyId), eq(t.companies.installationId, actor.installationId))).limit(1);
      if (company?.mfaRequired) throw new ConflictException('New members cannot be invited while company-wide MFA is mandatory; enroll the user before activating the policy.');
      const roles = roleIds.length ? await tx.select({ id: t.roles.id, isSystem: t.roles.isSystem, mfaRequired: t.roles.mfaRequired }).from(t.roles).where(and(eq(t.roles.installationId, actor.installationId), eq(t.roles.companyId, actor.companyId), inArray(t.roles.id, roleIds))) : [];
      if (roles.length !== roleIds.length || roles.some((role: any) => role.isSystem || role.mfaRequired)) throw new ForbiddenException('Only existing non-system roles can be assigned during invitation.');
      const [user] = await tx.insert(t.users).values({ installationId: actor.installationId, username: username.trim(), normalizedUsername: normalized, passwordHash: null, isActive: false }).returning({ id: t.users.id, username: t.users.username });
      const [membership] = await tx.insert(t.memberships).values({ installationId: actor.installationId, companyId: actor.companyId, userId: user.id, isActive: true }).returning({ id: t.memberships.id });
      if (roleIds.length) await tx.insert(t.membershipRoles).values(roleIds.map((roleId) => ({ installationId: actor.installationId, companyId: actor.companyId, membershipId: membership.id, roleId })));
      const rawToken = this.createToken(actor.installationId, actor.companyId);
      await tx.insert(t.accountTokens).values({ installationId: actor.installationId, companyId: actor.companyId, userId: user.id, purpose: 'INVITATION', tokenHash: this.hash(rawToken), expiresAt: new Date(Date.now() + INVITATION_TTL_MS), createdByUserId: actor.userId });
      await this.audit(tx, t, actor, user.id, 'account.invitation.created', { membershipId: membership.id, roleCount: roleIds.length });
      return { user, membershipId: membership.id, activationToken: rawToken, expiresInSeconds: INVITATION_TTL_MS / 1000, delivery: 'manual_secure_handoff' as const };
    });
  }

  async issuePasswordReset(actor: AuthenticatedSession, membershipId: string) {
    return this.database.withTenantScope(actor, async (tx: any) => {
      const t = this.database.schema as any;
      await this.requirePermission(tx, t, actor, 'users.manage');
      const [membership] = await tx.select({ membershipActive: t.memberships.isActive, userId: t.users.id, username: t.users.username, userActive: t.users.isActive }).from(t.memberships).innerJoin(t.users, and(eq(t.users.id, t.memberships.userId), eq(t.users.installationId, t.memberships.installationId))).where(and(eq(t.memberships.id, membershipId), eq(t.memberships.installationId, actor.installationId), eq(t.memberships.companyId, actor.companyId))).limit(1);
      if (!membership?.membershipActive || !membership.userActive) throw new UnauthorizedException('Account is unavailable.');
      const rawToken = this.createToken(actor.installationId, actor.companyId);
      await tx.update(t.accountTokens).set({ consumedAt: new Date() }).where(and(eq(t.accountTokens.installationId, actor.installationId), eq(t.accountTokens.companyId, actor.companyId), eq(t.accountTokens.userId, membership.userId), eq(t.accountTokens.purpose, 'PASSWORD_RESET'), isNull(t.accountTokens.consumedAt)));
      await tx.insert(t.accountTokens).values({ installationId: actor.installationId, companyId: actor.companyId, userId: membership.userId, purpose: 'PASSWORD_RESET', tokenHash: this.hash(rawToken), expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS), createdByUserId: actor.userId });
      await this.audit(tx, t, actor, membership.userId, 'account.password_reset.issued', { membershipId });
      return { username: membership.username, resetToken: rawToken, expiresInSeconds: PASSWORD_RESET_TTL_MS / 1000, delivery: 'manual_secure_handoff' as const };
    });
  }

  async activate(token: string, password: string): Promise<{ activated: true }> {
    this.assertPassword(password);
    return this.consumeToken(token, 'INVITATION', async (tx, t, record) => {
      const passwordHash = await this.passwordHash(password); const now = new Date();
      await tx.update(t.users).set({ passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, sessionVersion: (await this.userSessionVersion(tx, t, record.userId)) + 1 }).where(and(eq(t.users.id, record.userId), eq(t.users.installationId, record.installationId)));
      await tx.update(t.sessions).set({ revokedAt: now }).where(and(eq(t.sessions.installationId, record.installationId), eq(t.sessions.companyId, record.companyId), eq(t.sessions.userId, record.userId), isNull(t.sessions.revokedAt)));
      await tx.insert(t.auditEvents).values({ installationId: record.installationId, companyId: record.companyId, actorUserId: record.userId, targetUserId: record.userId, action: 'account.activated', metadata: {} });
      return { activated: true as const };
    });
  }

  async resetPassword(token: string, password: string): Promise<{ reset: true }> {
    this.assertPassword(password);
    return this.consumeToken(token, 'PASSWORD_RESET', async (tx, t, record) => {
      const passwordHash = await this.passwordHash(password); const now = new Date();
      await tx.update(t.users).set({ passwordHash, failedLoginCount: 0, lockedUntil: null, sessionVersion: (await this.userSessionVersion(tx, t, record.userId)) + 1 }).where(and(eq(t.users.id, record.userId), eq(t.users.installationId, record.installationId)));
      await tx.update(t.sessions).set({ revokedAt: now }).where(and(eq(t.sessions.installationId, record.installationId), eq(t.sessions.companyId, record.companyId), eq(t.sessions.userId, record.userId), isNull(t.sessions.revokedAt)));
      await tx.insert(t.auditEvents).values({ installationId: record.installationId, companyId: record.companyId, actorUserId: record.createdByUserId, targetUserId: record.userId, action: 'account.password_reset.completed', metadata: {} });
      return { reset: true as const };
    });
  }

  async changePassword(actor: AuthenticatedSession, currentPassword: string, newPassword: string): Promise<{ changed: true }> {
    this.assertPassword(newPassword);
    return this.database.withTenantScope(actor, async (tx: any) => {
      const t = this.database.schema as any;
      const [user] = await tx.select({ passwordHash: t.users.passwordHash, sessionVersion: t.users.sessionVersion }).from(t.users).where(and(eq(t.users.id, actor.userId), eq(t.users.installationId, actor.installationId))).limit(1);
      if (!user?.passwordHash || !(await this.verifyPassword(currentPassword, user.passwordHash))) throw new UnauthorizedException('Current password is incorrect.');
      await tx.update(t.users).set({ passwordHash: await this.passwordHash(newPassword), failedLoginCount: 0, lockedUntil: null, sessionVersion: user.sessionVersion + 1 }).where(and(eq(t.users.id, actor.userId), eq(t.users.installationId, actor.installationId)));
      await tx.update(t.sessions).set({ revokedAt: new Date() }).where(and(eq(t.sessions.installationId, actor.installationId), eq(t.sessions.companyId, actor.companyId), eq(t.sessions.userId, actor.userId), isNull(t.sessions.revokedAt)));
      await this.audit(tx, t, actor, actor.userId, 'account.password.changed', {});
      return { changed: true as const };
    });
  }

  async listAuditEvents(actor: AuthenticatedSession, take = 50) {
    return this.database.withTenantScope(actor, async (tx: any) => {
      const t = this.database.schema as any; await this.requirePermission(tx, t, actor, 'audit.read');
      return tx.select().from(t.auditEvents).where(and(eq(t.auditEvents.installationId, actor.installationId), eq(t.auditEvents.companyId, actor.companyId))).orderBy(desc(t.auditEvents.createdAt)).limit(Math.min(Math.max(take, 1), 100));
    });
  }

  private async consumeToken<T>(rawToken: string, purpose: 'INVITATION' | 'PASSWORD_RESET', operation: (tx: any, t: any, record: any) => Promise<T>): Promise<T> {
    if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 128) throw new UnauthorizedException('Token is invalid or expired.');
    const tokenParts = rawToken.split('.');
    if (tokenParts.length !== 3 || !this.isUuid(tokenParts[0]) || !this.isUuid(tokenParts[1]) || !/^[A-Za-z0-9_-]{32,}$/.test(tokenParts[2])) throw new UnauthorizedException('Token is invalid or expired.');
    const tokenHash = this.hash(rawToken); const now = new Date(); const scope = { installationId: tokenParts[0], companyId: tokenParts[1] };
    return this.database.withTenantScope(scope, async (tx: any) => {
      const t = this.database.schema as any;
      const [record] = await tx.select().from(t.accountTokens).where(and(eq(t.accountTokens.installationId, scope.installationId), eq(t.accountTokens.companyId, scope.companyId), eq(t.accountTokens.tokenHash, tokenHash), eq(t.accountTokens.purpose, purpose), isNull(t.accountTokens.consumedAt), gt(t.accountTokens.expiresAt, now))).limit(1);
      if (!record) throw new UnauthorizedException('Token is invalid or expired.');
      const consumed = await tx.update(t.accountTokens).set({ consumedAt: now }).where(and(eq(t.accountTokens.id, record.id), isNull(t.accountTokens.consumedAt), gt(t.accountTokens.expiresAt, now))).returning({ id: t.accountTokens.id });
      if (consumed.length !== 1) throw new UnauthorizedException('Token is invalid or expired.');
      return operation(tx, t, record);
    });
  }

  private async requirePermission(tx: any, t: any, actor: AuthenticatedSession, permissionCode: string): Promise<void> {
    const rows = await tx.select({ permissionCode: t.rolePermissions.permissionCode }).from(t.memberships).innerJoin(t.users, and(eq(t.users.id, t.memberships.userId), eq(t.users.installationId, t.memberships.installationId))).innerJoin(t.membershipRoles, and(eq(t.membershipRoles.membershipId, t.memberships.id), eq(t.membershipRoles.installationId, t.memberships.installationId), eq(t.membershipRoles.companyId, t.memberships.companyId))).innerJoin(t.roles, and(eq(t.roles.id, t.membershipRoles.roleId), eq(t.roles.installationId, t.membershipRoles.installationId), eq(t.roles.companyId, t.membershipRoles.companyId))).innerJoin(t.rolePermissions, and(eq(t.rolePermissions.roleId, t.roles.id), eq(t.rolePermissions.installationId, t.roles.installationId), eq(t.rolePermissions.companyId, t.roles.companyId))).where(and(eq(t.memberships.installationId, actor.installationId), eq(t.memberships.companyId, actor.companyId), eq(t.memberships.userId, actor.userId), eq(t.memberships.isActive, true), eq(t.users.isActive, true), eq(t.rolePermissions.permissionCode, permissionCode))).limit(1);
    if (!rows.length) throw new ForbiddenException(`Missing permission: ${permissionCode}.`);
  }
  private async audit(tx: any, t: any, actor: AuthenticatedSession, targetUserId: string, action: string, metadata: Record<string, unknown>) { await tx.insert(t.auditEvents).values({ installationId: actor.installationId, companyId: actor.companyId, actorUserId: actor.userId, targetUserId, action, metadata }); }
  private async userSessionVersion(tx: any, t: any, userId: string): Promise<number> { const [user] = await tx.select({ sessionVersion: t.users.sessionVersion }).from(t.users).where(eq(t.users.id, userId)).limit(1); return user?.sessionVersion ?? 0; }
  private normalizeUsername(username: string): string { if (typeof username !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,119}$/.test(username.trim())) throw new BadRequestException('Username must be 3–120 characters using letters, numbers, dot, underscore or hyphen.'); return username.trim().toUpperCase(); }
  private assertPassword(password: string): void { if (typeof password !== 'string' || password.length < 12 || password.length > 256 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) throw new BadRequestException('Password must be 12–256 characters and include upper-case, lower-case and numeric characters.'); }
  private async passwordHash(password: string): Promise<string> { const salt = randomBytes(16); const derived = await scrypt(password, salt, 64) as Buffer; return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`; }
  private async verifyPassword(password: string, encoded: string): Promise<boolean> { const parts = encoded.split('$'); if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[0-9a-f]{32}$/i.test(parts[1]) || !/^[0-9a-f]{128}$/i.test(parts[2])) return false; const derived = await scrypt(password, Buffer.from(parts[1], 'hex'), 64) as Buffer; const expected = Buffer.from(parts[2], 'hex'); return derived.length === expected.length && timingSafeEqual(derived, expected); }
  private createToken(installationId: string, companyId: string): string { return `${installationId}.${companyId}.${randomBytes(32).toString('base64url')}`; }
  private isUuid(value: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
  private hash(value: string): string { return createHash('sha256').update(value).digest('hex'); }
}
