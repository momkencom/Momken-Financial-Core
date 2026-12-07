import { BadRequestException } from '@nestjs/common';
import { DatabaseService } from './database.service';
import { assertTenantScope } from './tenant-scope';
import { sql } from 'drizzle-orm';

describe('Drizzle database configuration', () => {
  const oldEnv = { nodeEnv: process.env.NODE_ENV, sqlitePath: process.env.MFC_SQLITE_PATH, databaseUrl: process.env.DATABASE_URL };
  afterEach(() => {
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
    if (oldEnv.databaseUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = oldEnv.databaseUrl;
  });
  it('uses SQLite by default and executes a local query without Docker', async () => {
    process.env.NODE_ENV = 'development';
    process.env.MFC_SQLITE_PATH = ':memory:';
    const service = new DatabaseService();
    expect(service.dialect).toBe('sqlite');
    const rows = await service.db.all(sql`SELECT 1 AS value`);
    expect(rows[0].value).toBe(1);
    await expect(service.ping()).resolves.toBeUndefined();
    await service.onModuleDestroy();
  });
  it('requires PostgreSQL connection string in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.DATABASE_URL;
    expect(() => new DatabaseService()).toThrow('DATABASE_URL is required in production.');
  });
  it('rejects malformed tenant identifiers', () => {
    expect(() => assertTenantScope({ installationId: 'bad', companyId: 'bad' })).toThrow(BadRequestException);
  });
});
