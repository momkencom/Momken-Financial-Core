import { sql } from 'drizzle-orm';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { DatabaseService } from '../database/database.service';

const installationId = '11111111-1111-4111-8111-111111111111';
const companyId = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';
const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session' };

describe('AccountsService (Drizzle + SQLite integration)', () => {
  let database: DatabaseService;
  let service: AccountsService;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH };
  beforeEach(async () => {
    process.env.NODE_ENV = 'development'; process.env.MFC_SQLITE_PATH = ':memory:';
    database = new DatabaseService(); await database.onModuleInit(); service = new AccountsService(database);
    const t = database.schema as any;
    await database.db.insert(t.installations).values({ id: installationId, name: 'Test' });
    await database.db.insert(t.companies).values({ id: companyId, installationId, code: 'MAIN', name: 'Main' });
    await database.db.insert(t.users).values({ id: userId, installationId, username: 'admin', normalizedUsername: 'ADMIN', isActive: true });
    await database.db.insert(t.memberships).values({ installationId, companyId, userId });
    await database.db.insert(t.roles).values({ id: '44444444-4444-4444-8444-444444444444', installationId, companyId, name: 'Administrator', isSystem: true });
    await database.db.insert(t.membershipRoles).values({ installationId, companyId, membershipId: '55555555-5555-4555-8555-555555555555', roleId: '44444444-4444-4444-8444-444444444444' });
    await database.db.insert(t.rolePermissions).values({ installationId, companyId, roleId: '44444444-4444-4444-8444-444444444444', permissionCode: 'users.manage' });
    // Link the seeded role assignment to the actual membership identifier.
    await database.db.update(t.membershipRoles).set({ membershipId: (await database.db.select({ id: t.memberships.id }).from(t.memberships))[0].id });
  });
  afterEach(async () => {
    await database.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
  });

  it('creates an inactive account with a hashed, expiring invitation and audit record', async () => {
    const result = await service.invite(actor, 'new.user', []);
    const t = database.schema as any;
    const [user] = await database.db.select().from(t.users).where(sql`${t.users.id} = ${result.user.id}`);
    const [token] = await database.db.select().from(t.accountTokens);
    const [audit] = await database.db.select().from(t.auditEvents);
    expect(user.isActive).toBe(false); expect(user.passwordHash).toBeNull();
    expect(token.tokenHash).not.toBe(result.activationToken); expect(token.purpose).toBe('INVITATION');
    expect(audit.action).toBe('account.invitation.created');
  });

  it('denies invitations when the actor lacks users.manage', async () => {
    const t = database.schema as any;
    await database.db.delete(t.rolePermissions).where(sql`${t.rolePermissions.permissionCode} = 'users.manage'`);
    await expect(service.invite(actor, 'new.user', [])).rejects.toBeInstanceOf(ForbiddenException);
    expect(await database.db.select().from(t.users)).toHaveLength(1);
  });

  it('activates an invitation once and invalidates existing sessions', async () => {
    const result = await service.invite(actor, 'new.user', []);
    const t = database.schema as any;
    await database.db.insert(t.sessions).values({ installationId, companyId, userId: result.user.id, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 60000) });
    await expect(service.activate(result.activationToken, 'Strong-Password-2026!')).resolves.toEqual({ activated: true });
    const [user] = await database.db.select().from(t.users).where(sql`${t.users.id} = ${result.user.id}`);
    const [session] = await database.db.select().from(t.sessions);
    expect(user.isActive).toBe(true); expect(user.passwordHash).toContain('scrypt$'); expect(session.revokedAt).toBeInstanceOf(Date);
    await expect(service.activate(result.activationToken, 'Strong-Password-2026!')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects weak passwords before consuming an invitation', async () => {
    const result = await service.invite(actor, 'new.user', []);
    await expect(service.activate(result.activationToken, 'weak')).rejects.toBeInstanceOf(BadRequestException);
    const t = database.schema as any; const [token] = await database.db.select().from(t.accountTokens);
    expect(token.consumedAt).toBeNull();
  });

  it('filters audit events and neutralizes CSV formula injection during export', async () => {
    const t = database.schema as any;
    await database.db.insert(t.rolePermissions).values({ installationId, companyId, roleId: '44444444-4444-4444-8444-444444444444', permissionCode: 'audit.read' });
    await database.db.insert(t.auditEvents).values([
      { installationId, companyId, actorUserId: userId, action: 'rbac.role.created', metadata: { name: '=HYPERLINK("http://evil")' } },
      { installationId, companyId, actorUserId: userId, action: 'organization.branch.created', metadata: { code: 'HQ' } },
    ]);
    const filtered = await service.queryAuditEvents(actor, { action: 'rbac.' });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].actorUsername).toBe('admin');

    const csv = await service.exportAuditEvents(actor, 'csv', { action: 'rbac.' });
    expect(csv.contentType).toContain('text/csv');
    expect(csv.body).toContain('""name"":""=HYPERLINK');

    const json = await service.exportAuditEvents(actor, 'json', { search: 'HQ' });
    expect(json.contentType).toContain('application/json');
    expect(JSON.parse(json.body)).toHaveLength(1);
  });

  it('verifies hash-chained audit events and detects metadata tampering', async () => {
    const t = database.schema as any;
    await database.db.insert(t.rolePermissions).values({ installationId, companyId, roleId: '44444444-4444-4444-8444-444444444444', permissionCode: 'audit.read' });
    const inv1 = await service.invite(actor, 'user.one', []);
    await service.activate(inv1.activationToken, 'Strong-Password-2026!');
    await service.issuePasswordReset(actor, inv1.membershipId);

    const verified = await service.verifyAuditChain(actor);
    expect(verified.verified).toBe(true);
    expect(verified.chainedCount).toBe(3);
    expect(verified.brokenLinks).toHaveLength(0);
    expect(verified.headHash).toHaveLength(64);

    // Tamper with the first audit event's metadata directly in SQLite
    const events = await database.db.select().from(t.auditEvents);
    const first = events.find((e: any) => e.action === 'account.invitation.created');
    await database.db
      .update(t.auditEvents)
      .set({ metadata: { username: 'tampered.attacker' } })
      .where(sql`${t.auditEvents.id} = ${first.id}`);

    const tampered = await service.verifyAuditChain(actor);
    expect(tampered.verified).toBe(false);
    expect(tampered.brokenLinks.some((b) => b.id === first.id && /eventHash digest mismatch/i.test(b.reason))).toBe(true);
  });
});
