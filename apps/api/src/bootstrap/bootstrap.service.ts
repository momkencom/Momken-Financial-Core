import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseService } from '../database/database.service';

export interface BootstrapInput {
  installationName: string; companyCode: string; companyName: string;
  legalEntityCode: string; legalEntityName: string; branchCode: string; branchName: string;
  username: string; password: string;
}

const PERMISSIONS = [
  ['users.read', 'View users', 'identity'], ['users.manage', 'Manage users', 'identity'],
  ['roles.read', 'View roles', 'identity'], ['roles.manage', 'Manage roles and assignments', 'identity'],
  ['rbac.permissions.read', 'View permission catalog', 'identity'], ['organization.read', 'View organization structure', 'organization'],
  ['organization.manage', 'Manage organization structure', 'organization'], ['ledger.accounts.read', 'View chart of accounts', 'ledger'],
  ['ledger.accounts.manage', 'Manage chart of accounts', 'ledger'], ['ledger.journals.read', 'View journal entries', 'ledger'],
  ['ledger.journals.create', 'Create journal drafts', 'ledger'], ['ledger.journals.approve', 'Approve journal entries', 'ledger'],
  ['ledger.journals.post', 'Post journal entries', 'ledger'], ['ledger.journals.reverse', 'Reverse posted journal entries', 'ledger'],
  ['ledger.periods.manage', 'Manage accounting periods', 'ledger'], ['ledger.reports.read', 'View financial reports', 'reporting'],
  ['finance.settings.manage', 'Manage finance settings', 'finance'], ['audit.read', 'View audit events', 'security'],
] as const;

@Injectable()
export class BootstrapService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async provision(token: string, input: BootstrapInput): Promise<{ installationId: string; companyId: string; administratorUserId: string }> {
    this.assertToken(token);
    this.validate(input);
    const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
    const passwordHash = this.hashPassword(input.password);
    const tables = this.database.schema as any;
    const run = async (tx: any) => {
      // Serializable isolation plus the unique installation key protects concurrent first-run attempts.
      if (this.database.dialect === 'postgresql') {
        const { sql } = await import('drizzle-orm');
        await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL SERIALIZABLE`);
      }
      const [existing] = await tx.select({ id: tables.installations.id }).from(tables.installations).limit(1);
      if (existing) throw new ConflictException('This database has already been initialized.');

      const [installation] = await tx.insert(tables.installations).values({ name: input.installationName.trim() }).returning({ id: tables.installations.id });
      const [company] = await tx.insert(tables.companies).values({ installationId: installation.id, code: input.companyCode.trim().toUpperCase(), name: input.companyName.trim() }).returning({ id: tables.companies.id });
      await tx.insert(tables.legalEntities).values({ installationId: installation.id, companyId: company.id, code: input.legalEntityCode.trim().toUpperCase(), name: input.legalEntityName.trim() });
      await tx.insert(tables.branches).values({ installationId: installation.id, companyId: company.id, code: input.branchCode.trim().toUpperCase(), name: input.branchName.trim() });
      const [user] = await tx.insert(tables.users).values({ installationId: installation.id, username: input.username.trim(), normalizedUsername: input.username.trim().toUpperCase(), passwordHash }).returning({ id: tables.users.id });
      const [membership] = await tx.insert(tables.memberships).values({ installationId: installation.id, companyId: company.id, userId: user.id }).returning({ id: tables.memberships.id });

      for (const [code, description, module] of PERMISSIONS) {
        await tx.insert(tables.permissions).values({ code, description, module }).onConflictDoUpdate({ target: tables.permissions.code, set: { description, module } });
      }
      const [role] = await tx.insert(tables.roles).values({ installationId: installation.id, companyId: company.id, name: 'Administrator', isSystem: true }).returning({ id: tables.roles.id });
      await tx.insert(tables.rolePermissions).values(PERMISSIONS.map(([permissionCode]) => ({ installationId: installation.id, companyId: company.id, roleId: role.id, permissionCode })));
      await tx.insert(tables.membershipRoles).values({ installationId: installation.id, companyId: company.id, membershipId: membership.id, roleId: role.id });
      await tx.insert(tables.bootstrapStates).values({ installationId: installation.id, tokenHash, consumedAt: new Date() });
      return { installationId: installation.id, companyId: company.id, administratorUserId: user.id };
    };
    try {
      return await this.database.db.transaction(run);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      // A concurrent bootstrap may win the unique/serialization race; never expose partial state.
      const [existing] = await this.database.db.select({ id: tables.installations.id }).from(tables.installations).limit(1);
      if (existing) throw new ConflictException('This database has already been initialized.');
      throw error;
    }
  }

  private assertToken(token: string): void {
    const configuredToken = process.env.MFC_BOOTSTRAP_TOKEN ?? '';
    if (configuredToken.length < 32 || token.length < 32) throw new ForbiddenException('A configured high-entropy bootstrap token is required.');
    const expected = createHash('sha256').update(configuredToken, 'utf8').digest();
    const actual = createHash('sha256').update(token, 'utf8').digest();
    if (!timingSafeEqual(expected, actual)) throw new ForbiddenException('Invalid bootstrap token.');
  }

  private validate(input: BootstrapInput): void {
    const required = Object.values(input);
    if (required.some((value) => typeof value !== 'string' || !value.trim())) throw new ConflictException('All bootstrap fields are required.');
    if (input.password.length < 14 || input.password.length > 256) throw new ConflictException('Administrator password must contain 14–256 characters.');
    if (input.username.length > 120 || input.installationName.length > 160 || input.companyName.length > 200) throw new ConflictException('A bootstrap field exceeds its maximum length.');
  }

  private hashPassword(password: string): string {
    const salt = randomBytes(16);
    const derived = scryptSync(password, salt, 64);
    return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
  }
}
