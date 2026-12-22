import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { and, asc, count, eq, inArray, ne, isNull, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { AuthenticatedSession } from '../auth/auth.service';
import { verifyScryptPassword } from '../common/password';
import { requireAnyPermission, writeCompanyAudit } from '../common/tenant-rbac';

export const SENSITIVE_RBAC_PERMISSIONS = new Set<string>([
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

@Injectable()
export class RbacService {
  constructor(private readonly database: DatabaseService) {}
  private get t(): any { return this.database.schema; }

  async getMfaPolicy(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async tx => {
      await this.requireAdministrator(tx, actor);
      const [company] = await tx.select({ mfaRequired: this.t.companies.mfaRequired }).from(this.t.companies).where(and(eq(this.t.companies.id, actor.companyId), eq(this.t.companies.installationId, actor.installationId))).limit(1);
      if (!company) throw new NotFoundException('Company not found.');
      const rolePolicies = await tx.select({ id: this.t.roles.id, name: this.t.roles.name, mfaRequired: this.t.roles.mfaRequired }).from(this.t.roles).where(and(eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId))).orderBy(asc(this.t.roles.name));
      return { companyRequired: company.mfaRequired, rolePolicies };
    });
  }

  async setCompanyMfaRequired(actor: AuthenticatedSession, required: boolean) {
    return this.database.withTenantScope(actor, async tx => {
      await this.requireAdministrator(tx, actor);
      if (required) {
        const unenrolled = await tx.select({ id: this.t.memberships.id }).from(this.t.memberships).innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId))).where(and(eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId), eq(this.t.memberships.isActive, true), eq(this.t.users.isActive, true), eq(this.t.users.mfaEnabled, false))).limit(1);
        if (unenrolled.length) throw new ConflictException('All active company members must enroll in MFA before making it mandatory.');
      }
      await tx.update(this.t.companies).set({ mfaRequired: required }).where(and(eq(this.t.companies.id, actor.companyId), eq(this.t.companies.installationId, actor.installationId)));
      await this.audit(tx, actor, 'security.mfa.company_policy_changed', { required });
      return { mfaRequired: required };
    });
  }

  async setRoleMfaRequired(actor: AuthenticatedSession, roleId: string, required: boolean) {
    return this.database.withTenantScope(actor, async tx => {
      await this.requireAdministrator(tx, actor);
      await this.findRole(tx, actor, roleId);
      if (required) {
        const rows = await tx.select({ id: this.t.memberships.id }).from(this.t.membershipRoles).innerJoin(this.t.memberships, and(eq(this.t.memberships.id, this.t.membershipRoles.membershipId), eq(this.t.memberships.installationId, this.t.membershipRoles.installationId), eq(this.t.memberships.companyId, this.t.membershipRoles.companyId))).innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId))).where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.roleId, roleId), eq(this.t.memberships.isActive, true), eq(this.t.users.isActive, true), eq(this.t.users.mfaEnabled, false))).limit(1);
        if (rows.length) throw new ConflictException('All active members assigned to this role must enroll in MFA first.');
      }
      await tx.update(this.t.roles).set({ mfaRequired: required }).where(and(eq(this.t.roles.id, roleId), eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId)));
      await this.audit(tx, actor, 'security.mfa.role_policy_changed', { roleId, required });
      return { roleId, mfaRequired: required };
    });
  }

  async listRoles(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async tx => {
      await this.requirePermission(tx, actor, 'roles.read');
      const roles = await tx.select().from(this.t.roles).where(and(eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId))).orderBy(asc(this.t.roles.name));
      return Promise.all(roles.map(async (role: any) => {
        const permissions = await tx.select({ permission: this.t.permissions }).from(this.t.rolePermissions).innerJoin(this.t.permissions, eq(this.t.permissions.code, this.t.rolePermissions.permissionCode)).where(and(eq(this.t.rolePermissions.installationId, actor.installationId), eq(this.t.rolePermissions.companyId, actor.companyId), eq(this.t.rolePermissions.roleId, role.id))).orderBy(asc(this.t.rolePermissions.permissionCode));
        const [members] = await tx.select({ value: count() }).from(this.t.membershipRoles).where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.roleId, role.id)));
        return { ...role, permissions, _count: { memberships: Number(members.value) } };
      }));
    });
  }

  async listPermissions(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async tx => { await this.requirePermission(tx, actor, 'rbac.permissions.read'); return tx.select().from(this.t.permissions).orderBy(asc(this.t.permissions.module), asc(this.t.permissions.code)); });
  }

  async listUsers(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async tx => {
      await this.requirePermission(tx, actor, 'users.read');
      const memberships = await tx.select({ membership: this.t.memberships, user: { id: this.t.users.id, username: this.t.users.username, isActive: this.t.users.isActive, mfaEnabled: this.t.users.mfaEnabled, createdAt: this.t.users.createdAt } }).from(this.t.memberships).innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId))).where(and(eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId))).orderBy(asc(this.t.memberships.createdAt));
      return Promise.all(memberships.map(async (row: any) => {
        const roleLinks = await tx.select({ role: { id: this.t.roles.id, name: this.t.roles.name, isSystem: this.t.roles.isSystem, mfaRequired: this.t.roles.mfaRequired } }).from(this.t.membershipRoles).innerJoin(this.t.roles, and(eq(this.t.roles.id, this.t.membershipRoles.roleId), eq(this.t.roles.installationId, this.t.membershipRoles.installationId), eq(this.t.roles.companyId, this.t.membershipRoles.companyId))).where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.membershipId, row.membership.id)));
        const branchScopeRows = await tx
          .select({ branchId: this.t.membershipBranchScopes.branchId })
          .from(this.t.membershipBranchScopes)
          .where(
            and(
              eq(this.t.membershipBranchScopes.installationId, actor.installationId),
              eq(this.t.membershipBranchScopes.companyId, actor.companyId),
              eq(this.t.membershipBranchScopes.membershipId, row.membership.id),
            ),
          );
        return {
          ...row.membership,
          branchScopeMode: row.membership.branchScopeMode ?? 'ALL',
          branchIds: branchScopeRows.map((b: any) => b.branchId),
          user: row.user,
          roleLinks,
        };
      }));
    });
  }

  async createRole(actor: AuthenticatedSession, name: string) {
    const normalized = this.validateRoleName(name);
    return this.database.withTenantScope(actor, async tx => { await this.requirePermission(tx, actor, 'roles.manage'); try { const [role] = await tx.insert(this.t.roles).values({ installationId: actor.installationId, companyId: actor.companyId, name: normalized }).returning(); await this.audit(tx, actor, 'rbac.role.created', { roleId: role.id, name: role.name }); return role; } catch (error) { this.mapUniqueConflict(error); throw error; } });
  }

  async updateRole(actor: AuthenticatedSession, roleId: string, name: string) {
    const normalized = this.validateRoleName(name);
    return this.database.withTenantScope(actor, async tx => { await this.requirePermission(tx, actor, 'roles.manage'); const role = await this.findRole(tx, actor, roleId); if (role.isSystem) throw new ForbiddenException('System roles cannot be renamed.'); try { const [updated] = await tx.update(this.t.roles).set({ name: normalized }).where(and(eq(this.t.roles.id, roleId), eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId))).returning(); await this.audit(tx, actor, 'rbac.role.updated', { roleId, previousName: role.name, name: normalized }); return updated; } catch (error) { this.mapUniqueConflict(error); throw error; } });
  }

  async deleteRole(actor: AuthenticatedSession, roleId: string): Promise<{ deleted: true }> {
    return this.database.withTenantScope(actor, async tx => { await this.requirePermission(tx, actor, 'roles.manage'); const role = await this.findRole(tx, actor, roleId); if (role.isSystem) throw new ForbiddenException('System roles cannot be deleted.'); const [assigned] = await tx.select({ value: count() }).from(this.t.membershipRoles).where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.roleId, roleId))); if (Number(assigned.value)) throw new ConflictException('Remove this role from all memberships before deleting it.'); await tx.delete(this.t.rolePermissions).where(and(eq(this.t.rolePermissions.installationId, actor.installationId), eq(this.t.rolePermissions.companyId, actor.companyId), eq(this.t.rolePermissions.roleId, roleId))); await tx.delete(this.t.roles).where(and(eq(this.t.roles.id, roleId), eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId))); await this.audit(tx, actor, 'rbac.role.deleted', { roleId, name: role.name }); return { deleted: true }; });
  }

  async replaceRolePermissions(actor: AuthenticatedSession, roleId: string, permissionCodes: string[], currentPassword?: string) {
    if (!Array.isArray(permissionCodes) || permissionCodes.length > 100 || permissionCodes.some(code => typeof code !== 'string') || new Set(permissionCodes).size !== permissionCodes.length) throw new BadRequestException('Permission codes must be a unique array of at most 100 values.');
    return this.database.withTenantScope(actor, async tx => {
      await this.requirePermission(tx, actor, 'roles.manage'); const role = await this.findRole(tx, actor, roleId);
      if (role.isSystem) throw new ForbiddenException('Permissions on system roles cannot be changed.');
      const existingRows = await tx.select({ code: this.t.rolePermissions.permissionCode }).from(this.t.rolePermissions).where(and(eq(this.t.rolePermissions.installationId, actor.installationId), eq(this.t.rolePermissions.companyId, actor.companyId), eq(this.t.rolePermissions.roleId, roleId)));
      const existingSet = new Set<string>(existingRows.map((row: any) => row.code));
      const nextSet = new Set<string>(permissionCodes);
      const addedPermissions = permissionCodes.filter((code) => !existingSet.has(code));
      const removedPermissions = Array.from(existingSet).filter((code) => !nextSet.has(code));
      if (
        permissionCodes.some(code => code === 'roles.manage' || code === 'users.manage') ||
        removedPermissions.some(code => code === 'roles.manage' || code === 'users.manage')
      ) {
        await this.requireAdministrator(tx, actor);
      }
      const known = permissionCodes.length ? await tx.select({ code: this.t.permissions.code }).from(this.t.permissions).where(inArray(this.t.permissions.code, permissionCodes)) : [];
      if (known.length !== permissionCodes.length) throw new BadRequestException('One or more permission codes are unknown.');
      const [assignedMembers] = await tx.select({ value: count() }).from(this.t.membershipRoles).where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.roleId, roleId)));
      const assignedMemberCount = Number(assignedMembers?.value ?? 0);
      const touchedSensitive = [...addedPermissions, ...removedPermissions].filter((code) => SENSITIVE_RBAC_PERMISSIONS.has(code));
      const isSensitive = touchedSensitive.length > 0 || (assignedMemberCount > 0 && (addedPermissions.length > 0 || removedPermissions.length > 0));
      if (isSensitive) {
        if (typeof currentPassword !== 'string' || !currentPassword.length) {
          throw new ForbiddenException('Password re-verification is required before saving sensitive permission changes.');
        }
        const [actorUser] = await tx.select({ passwordHash: this.t.users.passwordHash, isActive: this.t.users.isActive, lockedUntil: this.t.users.lockedUntil }).from(this.t.users).where(and(eq(this.t.users.installationId, actor.installationId), eq(this.t.users.id, actor.userId))).limit(1);
        const now = new Date();
        const passwordValid = Boolean(
          actorUser &&
          actorUser.isActive &&
          (!actorUser.lockedUntil || actorUser.lockedUntil <= now) &&
          (await verifyScryptPassword(currentPassword, actorUser.passwordHash)),
        );
        if (!passwordValid) {
          throw new UnauthorizedException('Current password is incorrect.');
        }
      }
      await tx.delete(this.t.rolePermissions).where(and(eq(this.t.rolePermissions.installationId, actor.installationId), eq(this.t.rolePermissions.companyId, actor.companyId), eq(this.t.rolePermissions.roleId, roleId)));
      if (permissionCodes.length) await tx.insert(this.t.rolePermissions).values(permissionCodes.map(permissionCode => ({ installationId: actor.installationId, companyId: actor.companyId, roleId, permissionCode })));
      await this.audit(tx, actor, 'rbac.role.permissions_replaced', {
        roleId,
        roleName: role.name,
        permissionCount: permissionCodes.length,
        addedPermissions,
        removedPermissions,
        sensitiveChange: isSensitive,
        passwordReverified: isSensitive,
      });
      const [updated] = await tx.select().from(this.t.roles).where(and(eq(this.t.roles.id, roleId), eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId))).limit(1);
      const permissions = await tx.select({ permission: this.t.permissions }).from(this.t.rolePermissions).innerJoin(this.t.permissions, eq(this.t.permissions.code, this.t.rolePermissions.permissionCode)).where(and(eq(this.t.rolePermissions.installationId, actor.installationId), eq(this.t.rolePermissions.companyId, actor.companyId), eq(this.t.rolePermissions.roleId, roleId))).orderBy(asc(this.t.rolePermissions.permissionCode));
      return { ...updated, permissions };
    });
  }

  async setMembershipRoles(actor: AuthenticatedSession, membershipId: string, roleIds: string[]) {
    if (!Array.isArray(roleIds) || roleIds.length > 100 || roleIds.some(id => typeof id !== 'string') || new Set(roleIds).size !== roleIds.length) throw new BadRequestException('Role IDs must be a unique array of at most 100 values.');
    return this.database.withTenantScope(actor, async tx => {
      await this.requirePermission(tx, actor, 'roles.manage'); await this.lockCompany(tx, actor.companyId);
      const membership = await this.findMembership(tx, actor, membershipId);
      if (membership.userId === actor.userId) throw new ForbiddenException('You cannot change your own role assignments.');
      const roles = roleIds.length ? await tx.select({ id: this.t.roles.id, isSystem: this.t.roles.isSystem, mfaRequired: this.t.roles.mfaRequired }).from(this.t.roles).where(and(eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId), inArray(this.t.roles.id, roleIds))) : [];
      if (roles.length !== roleIds.length) throw new BadRequestException('One or more roles are not available in this company.');
      if (roles.some((role: any) => role.mfaRequired) && !membership.userMfaEnabled) throw new ConflictException('The target user must enroll in MFA before assignment to this role.');
      const currentAdmin = membership.roleLinks.some((link: any) => link.role.isSystem), nextAdmin = roles.some((role: any) => role.isSystem);
      if (currentAdmin || nextAdmin) await this.requireAdministrator(tx, actor);
      if (currentAdmin && !nextAdmin) await this.assertAnotherAdministrator(tx, actor, membershipId);
      await tx.delete(this.t.membershipRoles).where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.membershipId, membershipId)));
      if (roleIds.length) await tx.insert(this.t.membershipRoles).values(roleIds.map(roleId => ({ installationId: actor.installationId, companyId: actor.companyId, membershipId, roleId })));
      await this.audit(tx, actor, 'rbac.membership.roles_updated', { membershipId, targetUserId: membership.userId, roleCount: roleIds.length });
      return { membershipId, roleIds };
    });
  }

  async setMembershipActive(actor: AuthenticatedSession, membershipId: string, isActive: boolean) {
    return this.database.withTenantScope(actor, async tx => {
      await this.requirePermission(tx, actor, 'users.manage'); await this.lockCompany(tx, actor.companyId);
      const membership = await this.findMembership(tx, actor, membershipId);
      if (membership.userId === actor.userId && !isActive) throw new ForbiddenException('You cannot deactivate your own account.');
      const administrator = membership.roleLinks.some((link: any) => link.role.isSystem);
      if (administrator) await this.requireAdministrator(tx, actor);
      if (!isActive && membership.isActive && administrator) await this.assertAnotherAdministrator(tx, actor, membershipId);
      await tx.update(this.t.memberships).set({ isActive }).where(and(eq(this.t.memberships.id, membershipId), eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId)));
      if (!isActive) await tx.update(this.t.sessions).set({ revokedAt: new Date() }).where(and(eq(this.t.sessions.installationId, actor.installationId), eq(this.t.sessions.companyId, actor.companyId), eq(this.t.sessions.userId, membership.userId), isNull(this.t.sessions.revokedAt)));
      await this.audit(tx, actor, isActive ? 'rbac.membership.activated' : 'rbac.membership.deactivated', { membershipId, targetUserId: membership.userId });
      return { membershipId, isActive };
    });
  }

  async getMembershipBranchScope(actor: AuthenticatedSession, membershipId: string) {
    return this.database.withTenantScope(actor, async (tx) => {
      await requireAnyPermission(tx, this.t, actor, ['roles.read', 'users.read', 'roles.manage']);
      const membership = await this.findMembership(tx, actor, membershipId);
      const scopeRows = await tx
        .select({ branchId: this.t.membershipBranchScopes.branchId })
        .from(this.t.membershipBranchScopes)
        .where(
          and(
            eq(this.t.membershipBranchScopes.installationId, actor.installationId),
            eq(this.t.membershipBranchScopes.companyId, actor.companyId),
            eq(this.t.membershipBranchScopes.membershipId, membershipId),
          ),
        );
      return {
        membershipId,
        userId: membership.userId,
        branchScopeMode: membership.branchScopeMode ?? 'ALL',
        branchIds: scopeRows.map((row: any) => row.branchId),
      };
    });
  }

  async setMembershipBranchScope(
    actor: AuthenticatedSession,
    membershipId: string,
    branchScopeMode: 'ALL' | 'RESTRICTED',
    branchIds: string[],
  ) {
    if (branchScopeMode !== 'ALL' && branchScopeMode !== 'RESTRICTED') {
      throw new BadRequestException('branchScopeMode must be ALL or RESTRICTED.');
    }
    if (
      !Array.isArray(branchIds) ||
      branchIds.length > 100 ||
      branchIds.some((id) => typeof id !== 'string') ||
      new Set(branchIds).size !== branchIds.length
    ) {
      throw new BadRequestException('branchIds must be a unique array of at most 100 branch IDs.');
    }

    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'roles.manage');
      await this.lockCompany(tx, actor.companyId);
      const membership = await this.findMembership(tx, actor, membershipId);
      if (membership.userId === actor.userId && branchScopeMode === 'RESTRICTED') {
        throw new ForbiddenException('You cannot restrict your own branch access.');
      }
      if (membership.roleLinks.some((link: any) => link.role.isSystem) && branchScopeMode === 'RESTRICTED') {
        throw new ForbiddenException('Administrator memberships must retain ALL branch access.');
      }

      const normalizedBranchIds = branchScopeMode === 'ALL' ? [] : branchIds;
      if (normalizedBranchIds.length) {
        const foundBranches = await tx
          .select({ id: this.t.branches.id })
          .from(this.t.branches)
          .where(
            and(
              eq(this.t.branches.installationId, actor.installationId),
              eq(this.t.branches.companyId, actor.companyId),
              inArray(this.t.branches.id, normalizedBranchIds),
            ),
          );
        if (foundBranches.length !== normalizedBranchIds.length) {
          throw new BadRequestException('One or more branches do not belong to the active company.');
        }
      }

      await tx
        .update(this.t.memberships)
        .set({ branchScopeMode })
        .where(
          and(
            eq(this.t.memberships.id, membershipId),
            eq(this.t.memberships.installationId, actor.installationId),
            eq(this.t.memberships.companyId, actor.companyId),
          ),
        );

      await tx
        .delete(this.t.membershipBranchScopes)
        .where(
          and(
            eq(this.t.membershipBranchScopes.installationId, actor.installationId),
            eq(this.t.membershipBranchScopes.companyId, actor.companyId),
            eq(this.t.membershipBranchScopes.membershipId, membershipId),
          ),
        );

      if (normalizedBranchIds.length) {
        await tx.insert(this.t.membershipBranchScopes).values(
          normalizedBranchIds.map((branchId) => ({
            installationId: actor.installationId,
            companyId: actor.companyId,
            membershipId,
            branchId,
          })),
        );
      }

      await this.audit(
        tx,
        actor,
        'rbac.membership.branch_scope_updated',
        {
          membershipId,
          targetUserId: membership.userId,
          branchScopeMode,
          branchCount: normalizedBranchIds.length,
        },
        membership.userId,
      );

      return {
        membershipId,
        userId: membership.userId,
        branchScopeMode,
        branchIds: normalizedBranchIds,
      };
    });
  }

  private async requirePermission(tx: any, actor: AuthenticatedSession, code: string) {
    const rows = await tx.select({ code: this.t.rolePermissions.permissionCode }).from(this.t.memberships)
      .innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId)))
      .innerJoin(this.t.membershipRoles, and(eq(this.t.membershipRoles.membershipId, this.t.memberships.id), eq(this.t.membershipRoles.installationId, this.t.memberships.installationId), eq(this.t.membershipRoles.companyId, this.t.memberships.companyId)))
      .innerJoin(this.t.roles, and(eq(this.t.roles.id, this.t.membershipRoles.roleId), eq(this.t.roles.installationId, this.t.membershipRoles.installationId), eq(this.t.roles.companyId, this.t.membershipRoles.companyId)))
      .innerJoin(this.t.rolePermissions, and(eq(this.t.rolePermissions.roleId, this.t.roles.id), eq(this.t.rolePermissions.installationId, this.t.roles.installationId), eq(this.t.rolePermissions.companyId, this.t.roles.companyId)))
      .where(and(eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId), eq(this.t.memberships.userId, actor.userId), eq(this.t.memberships.isActive, true), eq(this.t.users.isActive, true), eq(this.t.rolePermissions.permissionCode, code))).limit(1);
    if (!rows.length) throw new ForbiddenException(`Missing permission: ${code}.`);
  }

  private async requireAdministrator(tx: any, actor: AuthenticatedSession) {
    const rows = await tx.select({ id: this.t.memberships.id }).from(this.t.memberships)
      .innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId)))
      .innerJoin(this.t.membershipRoles, and(eq(this.t.membershipRoles.membershipId, this.t.memberships.id), eq(this.t.membershipRoles.installationId, this.t.memberships.installationId), eq(this.t.membershipRoles.companyId, this.t.memberships.companyId)))
      .innerJoin(this.t.roles, and(eq(this.t.roles.id, this.t.membershipRoles.roleId), eq(this.t.roles.installationId, this.t.membershipRoles.installationId), eq(this.t.roles.companyId, this.t.membershipRoles.companyId)))
      .where(and(eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId), eq(this.t.memberships.userId, actor.userId), eq(this.t.memberships.isActive, true), eq(this.t.users.isActive, true), eq(this.t.roles.isSystem, true))).limit(1);
    if (!rows.length) throw new ForbiddenException('Only an active Administrator may delegate privileged access.');
  }

  private async findRole(tx: any, actor: AuthenticatedSession, roleId: string) {
    const [role] = await tx.select().from(this.t.roles).where(and(eq(this.t.roles.id, roleId), eq(this.t.roles.installationId, actor.installationId), eq(this.t.roles.companyId, actor.companyId))).limit(1);
    if (!role) throw new NotFoundException('Role not found.'); return role;
  }

  private async findMembership(tx: any, actor: AuthenticatedSession, membershipId: string) {
    const [membership] = await tx.select({ id: this.t.memberships.id, userId: this.t.memberships.userId, isActive: this.t.memberships.isActive, branchScopeMode: this.t.memberships.branchScopeMode, userMfaEnabled: this.t.users.mfaEnabled }).from(this.t.memberships)
      .innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId)))
      .where(and(eq(this.t.memberships.id, membershipId), eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId))).limit(1);
    if (!membership) throw new NotFoundException('Company membership not found.');
    const roleLinks = await tx.select({ role: { id: this.t.roles.id, name: this.t.roles.name, isSystem: this.t.roles.isSystem, mfaRequired: this.t.roles.mfaRequired } }).from(this.t.membershipRoles)
      .innerJoin(this.t.roles, and(eq(this.t.roles.id, this.t.membershipRoles.roleId), eq(this.t.roles.installationId, this.t.membershipRoles.installationId), eq(this.t.roles.companyId, this.t.membershipRoles.companyId)))
      .where(and(eq(this.t.membershipRoles.installationId, actor.installationId), eq(this.t.membershipRoles.companyId, actor.companyId), eq(this.t.membershipRoles.membershipId, membershipId)));
    return { ...membership, roleLinks };
  }

  private async assertAnotherAdministrator(tx: any, actor: AuthenticatedSession, excludedId: string) {
    const rows = await tx.select({ id: this.t.memberships.id }).from(this.t.memberships)
      .innerJoin(this.t.membershipRoles, and(eq(this.t.membershipRoles.membershipId, this.t.memberships.id), eq(this.t.membershipRoles.installationId, this.t.memberships.installationId), eq(this.t.membershipRoles.companyId, this.t.memberships.companyId)))
      .innerJoin(this.t.roles, and(eq(this.t.roles.id, this.t.membershipRoles.roleId), eq(this.t.roles.installationId, this.t.membershipRoles.installationId), eq(this.t.roles.companyId, this.t.membershipRoles.companyId)))
      .innerJoin(this.t.users, and(eq(this.t.users.id, this.t.memberships.userId), eq(this.t.users.installationId, this.t.memberships.installationId)))
      .where(and(eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, actor.companyId), eq(this.t.memberships.isActive, true), eq(this.t.users.isActive, true), ne(this.t.memberships.id, excludedId), eq(this.t.roles.isSystem, true))).limit(1);
    if (!rows.length) throw new ConflictException('The company must retain at least one active Administrator.');
  }

  private async lockCompany(tx: any, companyId: string) {
    if (this.database.dialect === 'postgresql') await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${companyId}))`);
  }
  private async audit(
    tx: any,
    actor: AuthenticatedSession,
    action: string,
    metadata: Record<string, unknown>,
    targetUserId: string | null = null,
  ) {
    await writeCompanyAudit(tx, this.t, actor, action, metadata, targetUserId);
  }
  private validateRoleName(name: string) { if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) throw new BadRequestException('Role name must contain 1–120 characters.'); return name.trim(); }
  private mapUniqueConflict(error: any) {
    const code = error?.code ?? error?.cause?.code ?? '';
    const msg = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`;
    if (
      code === 'SQLITE_CONSTRAINT' ||
      code === 'SQLITE_CONSTRAINT_UNIQUE' ||
      code === '23505' ||
      /UNIQUE constraint failed|duplicate key value/i.test(msg)
    ) {
      throw new ConflictException('A role with this name already exists in this company.');
    }
  }
}
