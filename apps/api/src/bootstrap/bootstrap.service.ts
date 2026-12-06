import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';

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
  constructor(private readonly prisma: PrismaService) {}

  async provision(token: string, input: BootstrapInput): Promise<{ installationId: string; companyId: string; administratorUserId: string }> {
    this.assertToken(token);
    this.validate(input);
    const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
    const passwordHash = this.hashPassword(input.password);
    return this.prisma.$transaction(async (tx) => {
      // Serialize first-install attempts even when two CLI processes start together.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('momken-financial-core-bootstrap'))`;
      const existing = await tx.installation.findFirst({ select: { id: true } });
      if (existing) throw new ConflictException('This database has already been initialized.');

      const installation = await tx.installation.create({ data: { name: input.installationName.trim() } });
      const company = await tx.company.create({ data: { installationId: installation.id, code: input.companyCode.trim().toUpperCase(), name: input.companyName.trim() } });
      await tx.legalEntity.create({ data: { installationId: installation.id, companyId: company.id, code: input.legalEntityCode.trim().toUpperCase(), name: input.legalEntityName.trim() } });
      await tx.branch.create({ data: { installationId: installation.id, companyId: company.id, code: input.branchCode.trim().toUpperCase(), name: input.branchName.trim() } });
      const user = await tx.user.create({ data: { installationId: installation.id, username: input.username.trim(), normalizedUsername: input.username.trim().toUpperCase(), passwordHash } });
      const membership = await tx.membership.create({ data: { installationId: installation.id, companyId: company.id, userId: user.id } });

      for (const [code, description, module] of PERMISSIONS) {
        await tx.permission.upsert({ where: { code }, create: { code, description, module }, update: { description, module } });
      }
      const role = await tx.role.create({ data: { installationId: installation.id, companyId: company.id, name: 'Administrator', isSystem: true } });
      await tx.rolePermission.createMany({ data: PERMISSIONS.map(([permissionCode]) => ({ installationId: installation.id, companyId: company.id, roleId: role.id, permissionCode })) });
      await tx.membershipRole.create({ data: { installationId: installation.id, companyId: company.id, membershipId: membership.id, roleId: role.id } });
      await tx.bootstrapState.create({ data: { installationId: installation.id, tokenHash, consumedAt: new Date() } });
      return { installationId: installation.id, companyId: company.id, administratorUserId: user.id };
    }, { isolationLevel: 'Serializable', timeout: 30000 });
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
