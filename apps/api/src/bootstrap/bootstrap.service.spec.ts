import { ConflictException, ForbiddenException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { BootstrapService } from './bootstrap.service';
import { DatabaseService } from '../database/database.service';

const token = 'one-time-bootstrap-secret-with-sufficient-entropy';
const input = { installationName: 'Momken Finance', companyCode: 'MAIN', companyName: 'Main Company', legalEntityCode: 'LE-1', legalEntityName: 'Main Legal Entity', branchCode: 'HQ', branchName: 'Head Office', username: 'admin', password: 'A-very-strong-password-123!' };

describe('BootstrapService (SQLite integration)', () => {
  let database: DatabaseService;
  let service: BootstrapService;
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH, token: process.env.MFC_BOOTSTRAP_TOKEN };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    process.env.MFC_SQLITE_PATH = ':memory:';
    process.env.MFC_BOOTSTRAP_TOKEN = token;
    database = new DatabaseService();
    service = new BootstrapService(database);
    const ddl = [
      `CREATE TABLE installations (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL)`,
      `CREATE TABLE companies (id TEXT PRIMARY KEY, installation_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1, mfa_required INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, UNIQUE(installation_id,code), UNIQUE(installation_id,id))`,
      `CREATE TABLE legal_entities (id TEXT PRIMARY KEY, installation_id TEXT NOT NULL, company_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(installation_id,company_id,code))`,
      `CREATE TABLE branches (id TEXT PRIMARY KEY, installation_id TEXT NOT NULL, company_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(installation_id,company_id,code))`,
      `CREATE TABLE users (id TEXT PRIMARY KEY, installation_id TEXT NOT NULL, username TEXT NOT NULL, normalized_username TEXT NOT NULL, password_hash TEXT, is_active INTEGER NOT NULL DEFAULT 1, failed_login_count INTEGER NOT NULL DEFAULT 0, session_version INTEGER NOT NULL DEFAULT 0, mfa_enabled INTEGER NOT NULL DEFAULT 0, mfa_secret_encrypted TEXT, mfa_pending_secret_encrypted TEXT, mfa_pending_expires_at INTEGER, mfa_last_totp_step INTEGER, locked_until INTEGER, created_at INTEGER NOT NULL, UNIQUE(installation_id,normalized_username), UNIQUE(installation_id,id))`,
      `CREATE TABLE memberships (id TEXT PRIMARY KEY, installation_id TEXT NOT NULL, company_id TEXT NOT NULL, user_id TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, UNIQUE(installation_id,company_id,user_id))`,
      `CREATE TABLE permissions (code TEXT PRIMARY KEY, description TEXT NOT NULL, module TEXT NOT NULL)`,
      `CREATE TABLE roles (id TEXT PRIMARY KEY, installation_id TEXT NOT NULL, company_id TEXT NOT NULL, name TEXT NOT NULL, is_system INTEGER NOT NULL DEFAULT 0, mfa_required INTEGER NOT NULL DEFAULT 0, UNIQUE(installation_id,company_id,name))`,
      `CREATE TABLE role_permissions (installation_id TEXT NOT NULL, company_id TEXT NOT NULL, role_id TEXT NOT NULL, permission_code TEXT NOT NULL, UNIQUE(installation_id,company_id,role_id,permission_code))`,
      `CREATE TABLE membership_roles (installation_id TEXT NOT NULL, company_id TEXT NOT NULL, membership_id TEXT NOT NULL, role_id TEXT NOT NULL, UNIQUE(installation_id,company_id,membership_id,role_id))`,
      `CREATE TABLE bootstrap_states (installation_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, consumed_at INTEGER, created_at INTEGER NOT NULL)`,
    ];
    for (const statement of ddl) await database.db.run(sql.raw(statement));
  });
  afterEach(async () => {
    await database.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
    if (oldEnv.token === undefined) delete process.env.MFC_BOOTSTRAP_TOKEN; else process.env.MFC_BOOTSTRAP_TOKEN = oldEnv.token;
  });

  it('creates the installation, company, initial administrator and permission grants atomically', async () => {
    const result = await service.provision(token, input);
    expect(result.installationId).toMatch(/[0-9a-f-]{36}/i);
    expect(result.companyId).toMatch(/[0-9a-f-]{36}/i);
    expect(result.administratorUserId).toMatch(/[0-9a-f-]{36}/i);
    const roles = await database.db.all(sql`SELECT name, is_system FROM roles`);
    const grants = await database.db.all(sql`SELECT permission_code FROM role_permissions`);
    const admin = await database.db.all(sql`SELECT username, normalized_username, password_hash FROM users`);
    const state = await database.db.all(sql`SELECT token_hash, consumed_at FROM bootstrap_states`);
    expect(roles).toEqual([{ name: 'Administrator', is_system: 1 }]);
    expect(grants).toHaveLength(18);
    expect(admin[0].normalized_username).toBe('ADMIN');
    expect(admin[0].password_hash).toMatch(/^scrypt\$/);
    expect(admin[0].password_hash).not.toContain(input.password);
    expect(state[0].token_hash).toHaveLength(64);
    expect(state[0].consumed_at).toBeTruthy();
  });

  it('rejects an invalid bootstrap token without creating records', async () => {
    await expect(service.provision('wrong-token', input)).rejects.toBeInstanceOf(ForbiddenException);
    const rows = await database.db.all(sql`SELECT id FROM installations`);
    expect(rows).toHaveLength(0);
  });

  it('refuses to initialize a database that already contains an installation', async () => {
    await service.provision(token, input);
    await expect(service.provision(token, input)).rejects.toBeInstanceOf(ConflictException);
  });

  it('allows only one winner when two first-run attempts race', async () => {
    const results = await Promise.allSettled([service.provision(token, input), service.provision(token, { ...input, companyCode: 'OTHER' })]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const installations = await database.db.all(sql`SELECT id FROM installations`);
    expect(installations).toHaveLength(1);
  });

  it('rolls back the complete bootstrap when a later insert fails', async () => {
    await database.db.run(sql`CREATE TRIGGER reject_bootstrap_state BEFORE INSERT ON bootstrap_states BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`);
    await expect(service.provision(token, input)).rejects.toThrow();
    const rows = await database.db.all(sql`SELECT id FROM installations`);
    expect(rows).toHaveLength(0);
  });
});
