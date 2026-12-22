import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { and, asc, count, eq } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';
import { MFC_PERMISSIONS } from '../bootstrap/bootstrap.service';
import { writeCompanyAudit } from '../common/tenant-rbac';
import { DatabaseService } from '../database/database.service';
import { LicensingService } from '../licensing/licensing.service';

@Injectable()
export class OrganizationService {
  constructor(
    private readonly database: DatabaseService,
    @Optional() private readonly licensing?: LicensingService,
  ) {}
  private get t(): any { return this.database.schema; }

  async listCompanies(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.read');
      const rows = await tx.select().from(this.t.companies).where(eq(this.t.companies.installationId, actor.installationId)).orderBy(asc(this.t.companies.code));
      return Promise.all(rows.map(async (c: any) => {
        const [le] = await tx.select({ value: count() }).from(this.t.legalEntities).where(and(eq(this.t.legalEntities.installationId, actor.installationId), eq(this.t.legalEntities.companyId, c.id)));
        const [br] = await tx.select({ value: count() }).from(this.t.branches).where(and(eq(this.t.branches.installationId, actor.installationId), eq(this.t.branches.companyId, c.id)));
        const [mb] = await tx.select({ value: count() }).from(this.t.memberships).where(and(eq(this.t.memberships.installationId, actor.installationId), eq(this.t.memberships.companyId, c.id)));
        return { ...c, _count: { legalEntities: Number(le.value), branches: Number(br.value), memberships: Number(mb.value) } };
      }));
    });
  }

  async createCompany(actor: AuthenticatedSession, input: { code: string; name: string }) {
    const code = this.normalizeCode(input.code);
    const name = this.normalizeName(input.name);
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      await this.licensing?.assertEntitlementAvailable(tx, actor.installationId, 'company');
      try {
        const [company] = await tx.insert(this.t.companies).values({ installationId: actor.installationId, code, name, isActive: true, mfaRequired: false }).returning();
        const [role] = await tx.insert(this.t.roles).values({ installationId: actor.installationId, companyId: company.id, name: 'Administrator', isSystem: true }).returning({ id: this.t.roles.id });
        for (const [permCode, description, module] of MFC_PERMISSIONS) {
          await tx.insert(this.t.permissions).values({ code: permCode, description, module }).onConflictDoNothing();
        }
        await tx.insert(this.t.rolePermissions).values(MFC_PERMISSIONS.map(([permissionCode]) => ({ installationId: actor.installationId, companyId: company.id, roleId: role.id, permissionCode })));
        const [membership] = await tx.insert(this.t.memberships).values({ installationId: actor.installationId, companyId: company.id, userId: actor.userId, isActive: true }).returning({ id: this.t.memberships.id });
        await tx.insert(this.t.membershipRoles).values({ installationId: actor.installationId, companyId: company.id, membershipId: membership.id, roleId: role.id });
        await this.audit(tx, actor, 'organization.company.created', { companyId: company.id, code, name });
        return company;
      } catch (error) {
        this.mapUniqueConflict(error, 'A company with this code already exists.');
        throw error;
      }
    });
  }

  async updateCompany(actor: AuthenticatedSession, companyId: string, input: { code?: string; name?: string; isActive?: boolean }) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      const [existing] = await tx.select().from(this.t.companies).where(and(eq(this.t.companies.id, companyId), eq(this.t.companies.installationId, actor.installationId))).limit(1);
      if (!existing) throw new NotFoundException('Company not found.');
      if (companyId === actor.companyId && input.isActive === false) throw new ForbiddenException('You cannot deactivate the currently active company.');
      const next: Record<string, unknown> = {};
      if (input.code !== undefined) next.code = this.normalizeCode(input.code);
      if (input.name !== undefined) next.name = this.normalizeName(input.name);
      if (input.isActive !== undefined) next.isActive = Boolean(input.isActive);
      if (!Object.keys(next).length) throw new BadRequestException('Provide at least one field to update.');
      try {
        const [updated] = await tx.update(this.t.companies).set(next).where(and(eq(this.t.companies.id, companyId), eq(this.t.companies.installationId, actor.installationId))).returning();
        await this.audit(tx, actor, 'organization.company.updated', { companyId, changes: next });
        return updated;
      } catch (error) {
        this.mapUniqueConflict(error, 'A company with this code already exists.');
        throw error;
      }
    });
  }

  async listLegalEntities(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.read');
      return tx.select().from(this.t.legalEntities).where(and(eq(this.t.legalEntities.installationId, actor.installationId), eq(this.t.legalEntities.companyId, actor.companyId))).orderBy(asc(this.t.legalEntities.code));
    });
  }

  async createLegalEntity(actor: AuthenticatedSession, input: { code: string; name: string }) {
    const code = this.normalizeCode(input.code);
    const name = this.normalizeName(input.name);
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      try {
        const [entity] = await tx.insert(this.t.legalEntities).values({ installationId: actor.installationId, companyId: actor.companyId, code, name }).returning();
        await this.audit(tx, actor, 'organization.legal_entity.created', { legalEntityId: entity.id, code, name });
        return entity;
      } catch (error) {
        this.mapUniqueConflict(error, 'A legal entity with this code already exists in this company.');
        throw error;
      }
    });
  }

  async updateLegalEntity(actor: AuthenticatedSession, id: string, input: { code?: string; name?: string }) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      const [existing] = await tx.select().from(this.t.legalEntities).where(and(eq(this.t.legalEntities.id, id), eq(this.t.legalEntities.installationId, actor.installationId), eq(this.t.legalEntities.companyId, actor.companyId))).limit(1);
      if (!existing) throw new NotFoundException('Legal entity not found.');
      const next: Record<string, unknown> = {};
      if (input.code !== undefined) next.code = this.normalizeCode(input.code);
      if (input.name !== undefined) next.name = this.normalizeName(input.name);
      if (!Object.keys(next).length) throw new BadRequestException('Provide at least one field to update.');
      try {
        const [updated] = await tx.update(this.t.legalEntities).set(next).where(and(eq(this.t.legalEntities.id, id), eq(this.t.legalEntities.installationId, actor.installationId), eq(this.t.legalEntities.companyId, actor.companyId))).returning();
        await this.audit(tx, actor, 'organization.legal_entity.updated', { legalEntityId: id, changes: next });
        return updated;
      } catch (error) {
        this.mapUniqueConflict(error, 'A legal entity with this code already exists in this company.');
        throw error;
      }
    });
  }

  async deleteLegalEntity(actor: AuthenticatedSession, id: string): Promise<{ deleted: true }> {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      const [existing] = await tx.select().from(this.t.legalEntities).where(and(eq(this.t.legalEntities.id, id), eq(this.t.legalEntities.installationId, actor.installationId), eq(this.t.legalEntities.companyId, actor.companyId))).limit(1);
      if (!existing) throw new NotFoundException('Legal entity not found.');
      await tx.delete(this.t.legalEntities).where(and(eq(this.t.legalEntities.id, id), eq(this.t.legalEntities.installationId, actor.installationId), eq(this.t.legalEntities.companyId, actor.companyId)));
      await this.audit(tx, actor, 'organization.legal_entity.deleted', { legalEntityId: id, code: existing.code, name: existing.name });
      return { deleted: true };
    });
  }

  async listBranches(actor: AuthenticatedSession) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.read');
      return tx.select().from(this.t.branches).where(and(eq(this.t.branches.installationId, actor.installationId), eq(this.t.branches.companyId, actor.companyId))).orderBy(asc(this.t.branches.code));
    });
  }

  async createBranch(actor: AuthenticatedSession, input: { code: string; name: string }) {
    const code = this.normalizeCode(input.code);
    const name = this.normalizeName(input.name);
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      try {
        const [branch] = await tx.insert(this.t.branches).values({ installationId: actor.installationId, companyId: actor.companyId, code, name }).returning();
        await this.audit(tx, actor, 'organization.branch.created', { branchId: branch.id, code, name });
        return branch;
      } catch (error) {
        this.mapUniqueConflict(error, 'A branch with this code already exists in this company.');
        throw error;
      }
    });
  }

  async updateBranch(actor: AuthenticatedSession, id: string, input: { code?: string; name?: string }) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      const [existing] = await tx.select().from(this.t.branches).where(and(eq(this.t.branches.id, id), eq(this.t.branches.installationId, actor.installationId), eq(this.t.branches.companyId, actor.companyId))).limit(1);
      if (!existing) throw new NotFoundException('Branch not found.');
      const next: Record<string, unknown> = {};
      if (input.code !== undefined) next.code = this.normalizeCode(input.code);
      if (input.name !== undefined) next.name = this.normalizeName(input.name);
      if (!Object.keys(next).length) throw new BadRequestException('Provide at least one field to update.');
      try {
        const [updated] = await tx.update(this.t.branches).set(next).where(and(eq(this.t.branches.id, id), eq(this.t.branches.installationId, actor.installationId), eq(this.t.branches.companyId, actor.companyId))).returning();
        await this.audit(tx, actor, 'organization.branch.updated', { branchId: id, changes: next });
        return updated;
      } catch (error) {
        this.mapUniqueConflict(error, 'A branch with this code already exists in this company.');
        throw error;
      }
    });
  }

  async deleteBranch(actor: AuthenticatedSession, id: string): Promise<{ deleted: true }> {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, 'organization.manage');
      const [existing] = await tx.select().from(this.t.branches).where(and(eq(this.t.branches.id, id), eq(this.t.branches.installationId, actor.installationId), eq(this.t.branches.companyId, actor.companyId))).limit(1);
      if (!existing) throw new NotFoundException('Branch not found.');
      await tx.delete(this.t.branches).where(and(eq(this.t.branches.id, id), eq(this.t.branches.installationId, actor.installationId), eq(this.t.branches.companyId, actor.companyId)));
      await this.audit(tx, actor, 'organization.branch.deleted', { branchId: id, code: existing.code, name: existing.name });
      return { deleted: true };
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

  private async audit(tx: any, actor: AuthenticatedSession, action: string, metadata: Record<string, unknown>) {
    await writeCompanyAudit(tx, this.t, actor, action, metadata);
  }

  private normalizeCode(code: string): string {
    const trimmed = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(trimmed)) throw new BadRequestException('Code must be 1–40 characters using letters, numbers, dot, underscore, or hyphen.');
    return trimmed;
  }

  private normalizeName(name: string): string {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed || trimmed.length > 200) throw new BadRequestException('Name must contain 1–200 characters.');
    return trimmed;
  }

  private mapUniqueConflict(error: any, message: string) {
    const code = error?.code ?? error?.cause?.code ?? '';
    const msg = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`;
    if (
      code === 'SQLITE_CONSTRAINT' ||
      code === 'SQLITE_CONSTRAINT_UNIQUE' ||
      code === '23505' ||
      /UNIQUE constraint failed|duplicate key value/i.test(msg)
    ) {
      throw new ConflictException(message);
    }
  }
}
