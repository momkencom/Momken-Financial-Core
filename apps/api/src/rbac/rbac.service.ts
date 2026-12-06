import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AuthenticatedSession } from '../auth/auth.service';

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  async getMfaPolicy(actor: AuthenticatedSession): Promise<{ companyRequired: boolean; rolePolicies: Array<{ id: string; name: string; mfaRequired: boolean }> }> {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requireAdministrator(tx, actor);
      const [company, roles] = await Promise.all([
        tx.company.findFirst({ where: { id: actor.companyId, installationId: actor.installationId }, select: { mfaRequired: true } }),
        tx.role.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId }, select: { id: true, name: true, mfaRequired: true }, orderBy: { name: 'asc' } }),
      ]);
      if (!company) throw new NotFoundException('Company not found.');
      return { companyRequired: company.mfaRequired, rolePolicies: roles };
    });
  }

  async setCompanyMfaRequired(actor: AuthenticatedSession, required: boolean): Promise<{ mfaRequired: boolean }> {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requireAdministrator(tx, actor);
      if (required) {
        const unenrolled = await tx.membership.count({ where: { installationId: actor.installationId, companyId: actor.companyId, isActive: true, user: { isActive: true, mfaEnabled: false } } });
        if (unenrolled > 0) throw new ConflictException('All active company members must enroll in MFA before making it mandatory.');
      }
      await tx.company.update({ where: { id: actor.companyId }, data: { mfaRequired: required } });
      await tx.auditEvent.create({ data: { installationId: actor.installationId, companyId: actor.companyId, actorUserId: actor.userId, action: 'security.mfa.company_policy_changed', metadata: { required } } });
      return { mfaRequired: required };
    });
  }

  async setRoleMfaRequired(actor: AuthenticatedSession, roleId: string, required: boolean): Promise<{ roleId: string; mfaRequired: boolean }> {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requireAdministrator(tx, actor);
      const role = await tx.role.findFirst({ where: { id: roleId, installationId: actor.installationId, companyId: actor.companyId }, select: { id: true } });
      if (!role) throw new NotFoundException('Role not found.');
      if (required) {
        const unenrolled = await tx.membershipRole.count({ where: { installationId: actor.installationId, companyId: actor.companyId, roleId, membership: { isActive: true, user: { isActive: true, mfaEnabled: false } } } });
        if (unenrolled > 0) throw new ConflictException('All active members assigned to this role must enroll in MFA first.');
      }
      await tx.role.update({ where: { id: roleId }, data: { mfaRequired: required } });
      await tx.auditEvent.create({ data: { installationId: actor.installationId, companyId: actor.companyId, actorUserId: actor.userId, action: 'security.mfa.role_policy_changed', metadata: { roleId, required } } });
      return { roleId, mfaRequired: required };
    });
  }

  async listRoles(actor: AuthenticatedSession) {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'roles.read');
      return tx.role.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId }, orderBy: { name: 'asc' }, include: { permissions: { include: { permission: true }, orderBy: { permissionCode: 'asc' } }, _count: { select: { memberships: true } } } });
    });
  }

  async listPermissions(actor: AuthenticatedSession) {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'rbac.permissions.read');
      return tx.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] });
    });
  }

  async listUsers(actor: AuthenticatedSession) {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'users.read');
      return tx.membership.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId }, orderBy: { createdAt: 'asc' }, include: { user: { select: { id: true, username: true, isActive: true, createdAt: true } }, roleLinks: { include: { role: { select: { id: true, name: true, isSystem: true } } } } } });
    });
  }

  async createRole(actor: AuthenticatedSession, name: string) {
    const normalized = this.validateRoleName(name);
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'roles.manage');
      try { return await tx.role.create({ data: { installationId: actor.installationId, companyId: actor.companyId, name: normalized } }); }
      catch (error) { this.mapUniqueConflict(error); throw error; }
    });
  }

  async updateRole(actor: AuthenticatedSession, roleId: string, name: string) {
    const normalized = this.validateRoleName(name);
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'roles.manage');
      const role = await this.findRole(tx, actor, roleId);
      if (role.isSystem) throw new ForbiddenException('System roles cannot be renamed.');
      try { return await tx.role.update({ where: { id: role.id }, data: { name: normalized } }); }
      catch (error) { this.mapUniqueConflict(error); throw error; }
    });
  }

  async deleteRole(actor: AuthenticatedSession, roleId: string): Promise<{ deleted: true }> {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'roles.manage');
      const role = await this.findRole(tx, actor, roleId);
      if (role.isSystem) throw new ForbiddenException('System roles cannot be deleted.');
      const assigned = await tx.membershipRole.count({ where: { installationId: actor.installationId, companyId: actor.companyId, roleId } });
      if (assigned > 0) throw new ConflictException('Remove this role from all memberships before deleting it.');
      await tx.role.delete({ where: { id: roleId } });
      return { deleted: true };
    });
  }

  async replaceRolePermissions(actor: AuthenticatedSession, roleId: string, permissionCodes: string[]) {
    if (!Array.isArray(permissionCodes) || permissionCodes.length > 100 || permissionCodes.some((code) => typeof code !== 'string') || new Set(permissionCodes).size !== permissionCodes.length) throw new BadRequestException('Permission codes must be a unique array of at most 100 values.');
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'roles.manage');
      const role = await this.findRole(tx, actor, roleId);
      if (role.isSystem) throw new ForbiddenException('Permissions on system roles cannot be changed.');
      if (permissionCodes.some((code) => code === 'roles.manage' || code === 'users.manage')) await this.requireAdministrator(tx, actor);
      const known = await tx.permission.findMany({ where: { code: { in: permissionCodes } }, select: { code: true } });
      if (known.length !== permissionCodes.length) throw new BadRequestException('One or more permission codes are unknown.');
      await tx.rolePermission.deleteMany({ where: { installationId: actor.installationId, companyId: actor.companyId, roleId } });
      if (permissionCodes.length) await tx.rolePermission.createMany({ data: permissionCodes.map((permissionCode) => ({ installationId: actor.installationId, companyId: actor.companyId, roleId, permissionCode })) });
      return tx.role.findFirst({ where: { id: roleId, installationId: actor.installationId, companyId: actor.companyId }, include: { permissions: { include: { permission: true } } } });
    });
  }

  async setMembershipRoles(actor: AuthenticatedSession, membershipId: string, roleIds: string[]) {
    if (!Array.isArray(roleIds) || roleIds.length > 100 || roleIds.some((id) => typeof id !== 'string') || new Set(roleIds).size !== roleIds.length) throw new BadRequestException('Role IDs must be a unique array of at most 100 values.');
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'roles.manage');
      await this.lockCompany(tx, actor.companyId);
      const membership = await this.findMembership(tx, actor, membershipId);
      if (membership.userId === actor.userId) throw new ForbiddenException('You cannot change your own role assignments.');
      const roles = roleIds.length ? await tx.role.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId, id: { in: roleIds } }, select: { id: true, isSystem: true, mfaRequired: true } }) : [];
      if (roles.length !== roleIds.length) throw new BadRequestException('One or more roles are not available in this company.');
      if (roles.some((role: any) => role.mfaRequired) && !membership.user?.mfaEnabled) throw new ConflictException('The target user must enroll in MFA before assignment to this role.');
      const requestedAdministrator = roles.some((role: any) => role.isSystem);
      const currentAdmin = membership.roleLinks.some((link: any) => link.role.isSystem);
      const willBeAdmin = requestedAdministrator;
      if (currentAdmin || willBeAdmin) await this.requireAdministrator(tx, actor);
      if (currentAdmin && !willBeAdmin) await this.assertAnotherAdministrator(tx, actor, membershipId);
      await tx.membershipRole.deleteMany({ where: { installationId: actor.installationId, companyId: actor.companyId, membershipId } });
      if (roleIds.length) await tx.membershipRole.createMany({ data: roleIds.map((roleId) => ({ installationId: actor.installationId, companyId: actor.companyId, membershipId, roleId })) });
      return { membershipId, roleIds };
    });
  }

  async setMembershipActive(actor: AuthenticatedSession, membershipId: string, isActive: boolean) {
    return this.prisma.withTenantScope(actor, async (tx: any) => {
      await this.requirePermission(tx, actor, 'users.manage');
      await this.lockCompany(tx, actor.companyId);
      const membership = await this.findMembership(tx, actor, membershipId);
      if (membership.userId === actor.userId && !isActive) throw new ForbiddenException('You cannot deactivate your own account.');
      const isAdministrator = membership.roleLinks.some((link: any) => link.role.isSystem);
      if (isAdministrator) await this.requireAdministrator(tx, actor);
      if (!isActive && membership.isActive && isAdministrator) await this.assertAnotherAdministrator(tx, actor, membershipId);
      await tx.membership.update({ where: { id: membershipId }, data: { isActive } });
      if (!isActive) {
        await tx.session.updateMany({ where: { installationId: actor.installationId, companyId: actor.companyId, userId: membership.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      return { membershipId, isActive };
    });
  }

  private async requirePermission(tx: any, actor: AuthenticatedSession, code: string): Promise<void> {
    const membership = await tx.membership.findFirst({ where: { installationId: actor.installationId, companyId: actor.companyId, userId: actor.userId, isActive: true, user: { isActive: true } }, include: { roleLinks: { include: { role: { include: { permissions: { select: { permissionCode: true } } } } } } } });
    if (!membership) throw new ForbiddenException('An active company membership is required.');
    const granted = membership.roleLinks.some((link: any) => link.role.permissions.some((permission: any) => permission.permissionCode === code));
    if (!granted) throw new ForbiddenException(`Missing permission: ${code}.`);
  }

  private async requireAdministrator(tx: any, actor: AuthenticatedSession): Promise<void> {
    const membership = await tx.membership.findFirst({ where: { installationId: actor.installationId, companyId: actor.companyId, userId: actor.userId, isActive: true, user: { isActive: true } }, include: { roleLinks: { include: { role: { select: { isSystem: true } } } } } });
    if (!membership || !membership.roleLinks.some((link: any) => link.role.isSystem)) throw new ForbiddenException('Only an active Administrator may delegate privileged access.');
  }

  private async findRole(tx: any, actor: AuthenticatedSession, roleId: string) {
    const role = await tx.role.findFirst({ where: { id: roleId, installationId: actor.installationId, companyId: actor.companyId } });
    if (!role) throw new NotFoundException('Role not found.');
    return role;
  }

  private async findMembership(tx: any, actor: AuthenticatedSession, membershipId: string) {
    const membership = await tx.membership.findFirst({ where: { id: membershipId, installationId: actor.installationId, companyId: actor.companyId }, include: { user: { select: { mfaEnabled: true } }, roleLinks: { include: { role: { select: { id: true, name: true, isSystem: true, mfaRequired: true } } } } } });
    if (!membership) throw new NotFoundException('Company membership not found.');
    return membership;
  }

  private async assertAnotherAdministrator(tx: any, actor: AuthenticatedSession, excludedMembershipId: string): Promise<void> {
    const administrators = await tx.membership.findMany({ where: { installationId: actor.installationId, companyId: actor.companyId, isActive: true, id: { not: excludedMembershipId }, roleLinks: { some: { role: { isSystem: true } } } }, select: { id: true }, take: 1 });
    if (!administrators.length) throw new ConflictException('The company must retain at least one active Administrator.');
  }

  private async lockCompany(tx: any, companyId: string): Promise<void> {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${companyId}))`;
  }

  private validateRoleName(name: string): string {
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) throw new BadRequestException('Role name must contain 1–120 characters.');
    return name.trim();
  }

  private mapUniqueConflict(error: any): void {
    if (error?.code === 'P2002') throw new ConflictException('A role with this name already exists in this company.');
  }
}
