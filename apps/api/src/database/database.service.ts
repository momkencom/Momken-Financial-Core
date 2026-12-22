import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleSqlite } from 'drizzle-orm/libsql';
import { createClient, Client } from '@libsql/client';
import { drizzle as drizzlePostgres, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as sqliteSchema from './schema/sqlite';
import * as postgresSchema from './schema/postgres';
import { assertTenantScope, TenantScope } from './tenant-scope';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  readonly dialect = process.env.NODE_ENV === 'production' ? 'postgresql' : 'sqlite';
  private sqlite?: Client;
  private pool?: Pool;
  readonly db: any;
  readonly schema: typeof sqliteSchema | typeof postgresSchema;

  constructor() {
    if (this.dialect === 'sqlite') {
      const configured = process.env.MFC_SQLITE_PATH;
      const file = configured
        ? (configured === ':memory:' ? configured : resolve(configured))
        : resolve(__dirname, '../../data/mfc-development.sqlite');
      if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
      this.sqlite = createClient({ url: file === ':memory:' ? 'file::memory:' : `file:${file}` });
      this.schema = sqliteSchema;
      this.db = drizzleSqlite(this.sqlite, { schema: sqliteSchema });
    } else {
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) throw new Error('DATABASE_URL is required in production.');
      this.pool = new Pool({ connectionString, max: Number(process.env.MFC_DB_POOL_SIZE ?? 10), ssl: process.env.MFC_DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined });
      this.schema = postgresSchema;
      this.db = drizzlePostgres(this.pool, { schema: postgresSchema });
    }
  }

  async ping(): Promise<void> {
    if (this.sqlite) await this.sqlite.execute('SELECT 1');
    else await this.pool!.query('SELECT 1');
  }

  async withTenantScope<T>(scope: TenantScope, operation: (tx: any) => Promise<T>): Promise<T> {
    assertTenantScope(scope);
    if (this.dialect === 'sqlite') return this.db.transaction((tx: any) => operation(tx));
    return this.db.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT set_config('mfc.installation_id', ${scope.installationId}, true)`);
      await tx.execute(sql`SELECT set_config('mfc.company_id', ${scope.companyId}, true)`);
      return operation(tx);
    });
  }

  async onModuleInit() {
    if (this.pool) {
      await this.pool.query('SELECT 1');
      return;
    }
    if (this.sqlite) {
      const dirCandidates = [
        resolve(__dirname, '../../drizzle/sqlite'),
        resolve(process.cwd(), 'drizzle/sqlite'),
        resolve(process.cwd(), 'apps/api/drizzle/sqlite'),
      ];
      const sqliteDir = dirCandidates.find((p) => existsSync(p));
      if (sqliteDir) {
        const migrationFiles = readdirSync(sqliteDir)
          .filter((name) => name.endsWith('.sql'))
          .sort();
        for (const file of migrationFiles) {
          const migration = readFileSync(join(sqliteDir, file), 'utf8');
          for (const statement of migration.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) {
            const alterAddMatch = statement.match(/^ALTER TABLE `([^`]+)` ADD `([^`]+)`/i);
            if (alterAddMatch) {
              const [, tableName, columnName] = alterAddMatch;
              const cols = await this.sqlite.execute(`PRAGMA table_info("${tableName}")`);
              if (cols.rows.some((r: any) => String(r.name) === columnName)) {
                continue;
              }
            }
            const idempotent = statement
              .replace(/^CREATE TABLE (?!IF NOT EXISTS )/i, 'CREATE TABLE IF NOT EXISTS ')
              .replace(/^CREATE UNIQUE INDEX (?!IF NOT EXISTS )/i, 'CREATE UNIQUE INDEX IF NOT EXISTS ')
              .replace(/^CREATE INDEX (?!IF NOT EXISTS )/i, 'CREATE INDEX IF NOT EXISTS ');
            await this.sqlite.execute(idempotent);
          }
        }
      }
    }
  }
  async onModuleDestroy() { await this.pool?.end(); this.sqlite?.close(); }
}
