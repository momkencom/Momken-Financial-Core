import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AuthenticatedSession } from '../auth/auth.service';
import { PrismaService } from '../database/prisma.service';
const scrypt = promisify(scryptCallback);
const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async invite(actor: AuthenticatedSession, username: string, roleIds: string[]) {
    const normalized = this.normalizeUsername(username);
    if (!Array.isArray(roleIds) || roleIds.length > 100 || new Set(roleIds).size !== roleIds.length) throw new BadRequestException('Role identifiers must be unique and limited to 100.');
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'users.manage');
      const existing = await tx.user.findUnique({ where: { installationId_normalizedUsername: { installationId: actor.installationId, normalizedUsername: normalized } } });
      if (existing) throw new ConflictException('This username already exists in the installation.');
      const company = await tx.company.findFirst({ where: { id: actor.companyId, installationId: actor.installationId }, select: { mfaRequired: true } });
      if (company?.mfaRequired) throw new ConflictException('New members cannot be invited while company-wide MFA is mandatory; enroll the user before activating the policy.');
      const roles = roleIds.length ? await tx.role.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId, id: { in: roleIds } }, select: { id: true, isSystem: true, mfaRequired: true } }) : [];
      if (roles.length !== roleIds.length || roles.some((role: any) => role.isSystem || role.mfaRequired)) throw new ForbiddenException('Only existing non-system roles can be assigned during invitation.');
      const user = await tx.user.create({ data: { installationId: actor.installationId, username: username.trim(), normalizedUsername: normalized, passwordHash: null, isActive: false }, select: { id: true, username: true } });
      const membership = await tx.membership.create({ data: { installationId: actor.installationId, companyId: actor.companyId, userId: user.id, isActive: true }, select: { id: true } });
      if (roleIds.length) await tx.membershipRole.createMany({ data: roleIds.map((roleId) => ({ installationId: actor.installationId, companyId: actor.companyId, membershipId: membership.id, roleId })) });
      const rawToken = this.createToken(actor.installationId, actor.companyId);
      await tx.accountToken.create({ data: { installationId: actor.installationId, companyId: actor.companyId, userId: user.id, purpose: 'INVITATION', tokenHash: this.hash(rawToken), expiresAt: new Date(Date.now() + INVITATION_TTL_MS), createdByUserId: actor.userId } });
      await this.audit(tx, actor, user.id, 'account.invitation.created', { membershipId: membership.id, roleCount: roleIds.length });
      return { user, membershipId: membership.id, activationToken: rawToken, expiresInSeconds: INVITATION_TTL_MS / 1000, delivery: 'manual_secure_handoff' as const };
    });
  }

  async issuePasswordReset(actor: AuthenticatedSession, membershipId: string) {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'users.manage');
      const membership = await tx.membership.findFirst({ where: { id: membershipId, installationId: actor.installationId, companyId: actor.companyId, isActive: true }, include: { user: { select: { id: true, username: true, isActive: true } } } });
      if (!membership || !membership.isActive || !membership.user.isActive) throw new UnauthorizedException('Account is unavailable.');
      const rawToken = this.createToken(actor.installationId, actor.companyId);
      await tx.accountToken.updateMany({ where: { installationId: actor.installationId, companyId: actor.companyId, userId: membership.user.id, purpose: 'PASSWORD_RESET', consumedAt: null }, data: { consumedAt: new Date() } });
      await tx.accountToken.create({ data: { installationId: actor.installationId, companyId: actor.companyId, userId: membership.user.id, purpose: 'PASSWORD_RESET', tokenHash: this.hash(rawToken), expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS), createdByUserId: actor.userId } });
      await this.audit(tx, actor, membership.user.id, 'account.password_reset.issued', { membershipId });
      return { username: membership.user.username, resetToken: rawToken, expiresInSeconds: PASSWORD_RESET_TTL_MS / 1000, delivery: 'manual_secure_handoff' as const };
    });
  }

  async activate(token: string, password: string): Promise<{ activated: true }> {
    this.assertPassword(password);
    return this.consumeToken(token, 'INVITATION', async (tx, record) => {
      const passwordHash = await this.passwordHash(password);
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, sessionVersion: { increment: 1 } } });
      await tx.session.updateMany({ where: { installationId: record.installationId, companyId: record.companyId, userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditEvent.create({ data: { installationId: record.installationId, companyId: record.companyId, actorUserId: record.userId, targetUserId: record.userId, action: 'account.activated', metadata: {} } });
      return { activated: true as const };
    });
  }

  async resetPassword(token: string, password: string): Promise<{ reset: true }> {
    this.assertPassword(password);
    return this.consumeToken(token, 'PASSWORD_RESET', async (tx, record) => {
      const passwordHash = await this.passwordHash(password);
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null, sessionVersion: { increment: 1 } } });
      await tx.session.updateMany({ where: { installationId: record.installationId, companyId: record.companyId, userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditEvent.create({ data: { installationId: record.installationId, companyId: record.companyId, actorUserId: record.createdByUserId, targetUserId: record.userId, action: 'account.password_reset.completed', metadata: {} } });
      return { reset: true as const };
    });
  }

  async changePassword(actor: AuthenticatedSession, currentPassword: string, newPassword: string): Promise<{ changed: true }> {
    this.assertPassword(newPassword);
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      const user = await tx.user.findUnique({ where: { installationId_id: { installationId: actor.installationId, id: actor.userId } }, select: { passwordHash: true } });
      if (!user?.passwordHash || !(await this.verifyPassword(currentPassword, user.passwordHash))) throw new UnauthorizedException('Current password is incorrect.');
      await tx.user.update({ where: { id: actor.userId }, data: { passwordHash: await this.passwordHash(newPassword), failedLoginCount: 0, lockedUntil: null, sessionVersion: { increment: 1 } } });
      await tx.session.updateMany({ where: { installationId: actor.installationId, companyId: actor.companyId, userId: actor.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit(tx, actor, actor.userId, 'account.password.changed', {});
      return { changed: true as const };
    });
  }

  private async consumeToken<T>(rawToken: string, purpose: 'INVITATION' | 'PASSWORD_RESET', operation: (tx: any, record: any) => Promise<T>): Promise<T> {
    if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 128) throw new UnauthorizedException('Token is invalid or expired.');
    const tokenParts = rawToken.split('.');
    if (tokenParts.length !== 3 || !this.isUuid(tokenParts[0]) || !this.isUuid(tokenParts[1]) || !/^[A-Za-z0-9_-]{32,}$/.test(tokenParts[2])) throw new UnauthorizedException('Token is invalid or expired.');
    const tokenHash = this.hash(rawToken);
    const now = new Date();
    return this.prisma.withTenantScope({ installationId: tokenParts[0], companyId: tokenParts[1] }, async (tx: any) => {
      const token = await tx.accountToken.findFirst({ where: { tokenHash, purpose, consumedAt: null, expiresAt: { gt: now } } });
      if (!token) throw new UnauthorizedException('Token is invalid or expired.');
      const consumed = await tx.accountToken.updateMany({ where: { id: token.id, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
      if (consumed.count !== 1) throw new UnauthorizedException('Token is invalid or expired.');
      return operation(tx, token);
    });
  }

  private async requirePermission(tx: any, actor: AuthenticatedSession, permissionCode: string): Promise<void> {
    const membership = await tx.membership.findFirst({ where: { installationId: actor.installationId, companyId: actor.companyId, userId: actor.userId, isActive: true, user: { isActive: true } }, include: { roleLinks: { include: { role: { include: { permissions: { select: { permissionCode: true } } } } } } } });
    if (!membership || !membership.roleLinks.some((link: any) => link.role.permissions.some((permission: any) => permission.permissionCode === permissionCode))) throw new ForbiddenException(`Missing permission: ${permissionCode}.`);
  }

  private async audit(tx: any, actor: AuthenticatedSession, targetUserId: string, action: string, metadata: Record<string, unknown>): Promise<void> {
    await tx.auditEvent.create({ data: { installationId: actor.installationId, companyId: actor.companyId, actorUserId: actor.userId, targetUserId, action, metadata } });
  }
  private normalizeUsername(username: string): string {
    if (typeof username !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,119}$/.test(username.trim())) throw new BadRequestException('Username must be 3–120 characters using letters, numbers, dot, underscore or hyphen.');
    return username.trim().toUpperCase();
  }
  private assertPassword(password: string): void {
    if (typeof password !== 'string' || password.length < 12 || password.length > 256 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) throw new BadRequestException('Password must be 12–256 characters and include upper-case, lower-case and numeric characters.');
  }
  private async passwordHash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derived = await scrypt(password, salt, 64) as Buffer;
    return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
  }
  private async verifyPassword(password: string, encoded: string): Promise<boolean> {
    const parts = encoded.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[0-9a-f]{32}$/i.test(parts[1]) || !/^[0-9a-f]{128}$/i.test(parts[2])) return false;
    const derived = await scrypt(password, Buffer.from(parts[1], 'hex'), 64) as Buffer;
    const expected = Buffer.from(parts[2], 'hex');
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  }
  private createToken(installationId: string, companyId: string): string { return `${installationId}.${companyId}.${randomBytes(32).toString('base64url')}`; }
  private isUuid(value: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
  async listAuditEvents(actor: AuthenticatedSession, take = 50) {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'audit.read');
      return tx.auditEvent.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId }, orderBy: { createdAt: 'desc' }, take: Math.min(Math.max(take, 1), 100) });
    });
  }

  private hash(value: string): string { return createHash('sha256').update(value).digest('hex'); }
}
