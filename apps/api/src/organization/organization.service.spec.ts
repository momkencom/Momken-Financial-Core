import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { OrganizationService } from './organization.service';

const installationId = '11111111-1111-4111-8111-111111111111';
const companyId = '22222222-2222-4222-8222-222222222222';
const adminId = '33333333-3333-4333-8333-333333333333';
const actor = { installationId, companyId, userId: adminId, username: 'admin', sessionId: 'session' };

describe('OrganizationService (Drizzle + SQLite integration)', () => {
  let db: DatabaseService;
  let service: OrganizationService;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    process.env.MFC_SQLITE_PATH = ':memory:';
    db = new DatabaseService();
    service = new OrganizationService(db);
    const migration = readFileSync(`${process.cwd()}/drizzle/sqlite/0000_even_black_bolt.sql`, 'utf8');
    for (const statement of migration.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) {
      await db.db.run(sql.raw(statement));
    }
    const t = db.schema as any;
    await db.db.insert(t.installations).values({ id: installationId, name: 'Test Installation' });
    await db.db.insert(t.companies).values({ id: companyId, installationId, code: 'MAIN', name: 'Main Company' });
    await db.db.insert(t.users).values({ id: adminId, installationId, username: 'admin', normalizedUsername: 'ADMIN', isActive: true });
    const [membership] = await db.db.insert(t.memberships).values({ installationId, companyId, userId: adminId }).returning();
    await db.db.insert(t.roles).values({ id: '55555555-5555-4555-8555-555555555555', installationId, companyId, name: 'Administrator', isSystem: true });
    await db.db.insert(t.membershipRoles).values({ installationId, companyId, membershipId: membership.id, roleId: '55555555-5555-4555-8555-555555555555' });
    await db.db.insert(t.permissions).values([
      { code: 'organization.read', description: 'Read org', module: 'organization' },
      { code: 'organization.manage', description: 'Manage org', module: 'organization' },
    ]);
    await db.db.insert(t.rolePermissions).values([
      { installationId, companyId, roleId: '55555555-5555-4555-8555-555555555555', permissionCode: 'organization.read' },
      { installationId, companyId, roleId: '55555555-5555-4555-8555-555555555555', permissionCode: 'organization.manage' },
    ]);
  });

  afterEach(async () => {
    await db.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
  });

  it('creates, updates, lists, and deletes legal entities and branches with audit records', async () => {
    const le = await service.createLegalEntity(actor, { code: 'le-1', name: 'Main LLC' });
    expect(le.code).toBe('LE-1');
    const updatedLe = await service.updateLegalEntity(actor, le.id, { name: 'Main Holdings LLC' });
    expect(updatedLe.name).toBe('Main Holdings LLC');
    expect(await service.listLegalEntities(actor)).toHaveLength(1);

    const br = await service.createBranch(actor, { code: 'hq', name: 'Headquarters' });
    expect(br.code).toBe('HQ');
    await service.deleteBranch(actor, br.id);
    expect(await service.listBranches(actor)).toHaveLength(0);

    const t = db.schema as any;
    const events = await db.db.select().from(t.auditEvents);
    expect(events.map((e: any) => e.action)).toEqual(expect.arrayContaining([
      'organization.legal_entity.created',
      'organization.legal_entity.updated',
      'organization.branch.created',
      'organization.branch.deleted',
    ]));
  });

  it('creates a new company with Administrator membership for creator and blocks deactivating active company', async () => {
    const created = await service.createCompany(actor, { code: 'sub', name: 'Subsidiary' });
    expect(created.code).toBe('SUB');
    const companies = await service.listCompanies(actor);
    expect(companies).toHaveLength(2);
    await expect(service.updateCompany(actor, companyId, { isActive: false })).rejects.toBeInstanceOf(ForbiddenException);
    const deactivated = await service.updateCompany(actor, created.id, { isActive: false });
    expect(deactivated.isActive).toBe(false);
    await expect(service.createCompany(actor, { code: 'SUB', name: 'Duplicate' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('denies organization mutations without organization.manage permission', async () => {
    const t = db.schema as any;
    await db.db.delete(t.rolePermissions).where(sql`${t.rolePermissions.permissionCode} = 'organization.manage'`);
    await expect(service.createBranch(actor, { code: 'B1', name: 'Branch 1' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
