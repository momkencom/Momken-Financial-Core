import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { AuthenticatedSession } from '../auth/auth.service';
import { writeCompanyAudit } from '../common/tenant-rbac';
import { DatabaseService } from '../database/database.service';

export type PartnerKind = 'customer' | 'vendor';
export interface PartnerInput {
  code: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  taxNumber?: string | null;
  address?: string | null;
}
export interface PartnerUpdate extends Partial<PartnerInput> { isActive?: boolean; }

@Injectable()
export class BusinessPartnersService {
  constructor(private readonly database: DatabaseService) {}
  private get t(): any { return this.database.schema; }
  private table(kind: PartnerKind): any { return kind === 'customer' ? this.t.customers : this.t.vendors; }
  private permission(kind: PartnerKind, action: 'read' | 'manage'): string {
    return kind === 'customer' ? `sales.customers.${action}` : `purchasing.vendors.${action}`;
  }

  async list(actor: AuthenticatedSession, kind: PartnerKind) {
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, this.permission(kind, 'read'));
      const table = this.table(kind);
      return tx.select().from(table)
        .where(and(eq(table.installationId, actor.installationId), eq(table.companyId, actor.companyId)))
        .orderBy(asc(table.code));
    });
  }

  async create(actor: AuthenticatedSession, kind: PartnerKind, input: PartnerInput) {
    const values = this.normalize(input);
    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, this.permission(kind, 'manage'));
      const table = this.table(kind);
      try {
        const [created] = await tx.insert(table).values({
          installationId: actor.installationId,
          companyId: actor.companyId,
          ...values,
          isActive: true,
        }).returning();
        await writeCompanyAudit(tx, this.t, actor, `${kind}.created`, { partnerId: created.id, code: created.code });
        return created;
      } catch (error) {
        this.mapUniqueConflict(error, kind);
        throw error;
      }
    });
  }

  async update(actor: AuthenticatedSession, kind: PartnerKind, id: string, input: PartnerUpdate) {
    const changes: Record<string, unknown> = {};
    if (input.code !== undefined) changes.code = this.normalizeCode(input.code);
    if (input.name !== undefined) changes.name = this.normalizeName(input.name);
    for (const field of ['email', 'phone', 'taxNumber', 'address'] as const) {
      if (input[field] !== undefined) changes[field] = this.optionalText(input[field], field);
    }
    if (input.isActive !== undefined) changes.isActive = input.isActive;
    if (!Object.keys(changes).length) throw new BadRequestException('Provide at least one field to update.');

    return this.database.withTenantScope(actor, async (tx) => {
      await this.requirePermission(tx, actor, this.permission(kind, 'manage'));
      const table = this.table(kind);
      const where = and(eq(table.id, id), eq(table.installationId, actor.installationId), eq(table.companyId, actor.companyId));
      const [existing] = await tx.select().from(table).where(where).limit(1);
      if (!existing) throw new NotFoundException(`${kind} not found.`);
      try {
        const [updated] = await tx.update(table).set(changes).where(where).returning();
        await writeCompanyAudit(tx, this.t, actor, `${kind}.updated`, { partnerId: id, changes });
        return updated;
      } catch (error) {
        this.mapUniqueConflict(error, kind);
        throw error;
      }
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

  private normalize(input: PartnerInput): PartnerInput {
    return {
      code: this.normalizeCode(input.code),
      name: this.normalizeName(input.name),
      email: this.optionalText(input.email, 'email', 254),
      phone: this.optionalText(input.phone, 'phone', 40),
      taxNumber: this.optionalText(input.taxNumber, 'tax number', 80),
      address: this.optionalText(input.address, 'address', 500),
    };
  }
  private normalizeCode(value: string): string {
    const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
    if (!/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(code)) throw new BadRequestException('Code must be 1–40 characters using letters, numbers, dot, underscore, or hyphen.');
    return code;
  }
  private normalizeName(value: string): string {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > 200) throw new BadRequestException('Name must contain 1–200 characters.');
    return name;
  }
  private optionalText(value: string | null | undefined, field: string, max = 500): string | null {
    if (value === undefined || value === null || value.trim() === '') return null;
    const text = value.trim();
    if (text.length > max) throw new BadRequestException(`${field} exceeds ${max} characters.`);
    return text;
  }
  private mapUniqueConflict(error: any, kind: PartnerKind) {
    const code = error?.code ?? error?.cause?.code ?? '';
    const message = `${error?.message ?? ''} ${error?.cause?.message ?? ''}`;
    if (code === 'SQLITE_CONSTRAINT' || code === 'SQLITE_CONSTRAINT_UNIQUE' || code === '23505' || /UNIQUE constraint failed|duplicate key value/i.test(message)) {
      throw new ConflictException(`A ${kind} with this code already exists in this company.`);
    }
  }
}
