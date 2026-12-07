import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle as drizzleSqlite } from 'drizzle-orm/libsql';
import { createClient, Client } from '@libsql/client';
import { drizzle as drizzlePostgres, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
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
      const configured = process.env.MFC_SQLITE_PATH ?? './data/mfc-development.sqlite';
      const file = configured === ':memory:' ? configured : resolve(configured);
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
    if (this.pool) await this.pool.query('SELECT 1');
    if (this.sqlite) {
      await this.sqlite.execute('SELECT 1');
      await this.ensureSqliteTables();
    }
  }

  private async ensureSqliteTables(): Promise<void> {
    if (!this.sqlite) return;
    try {
      const check = await this.sqlite.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='installations'");
      if (check.rows && check.rows.length > 0) return;

      const { readFileSync, existsSync } = await import('node:fs');
      const possiblePaths = [
        resolve(process.cwd(), 'drizzle/sqlite/0000_even_black_bolt.sql'),
        resolve(process.cwd(), 'apps/api/drizzle/sqlite/0000_even_black_bolt.sql'),
        resolve(__dirname, '../../drizzle/sqlite/0000_even_black_bolt.sql'),
      ];
      const migrationPath = possiblePaths.find((p) => existsSync(p));
      if (migrationPath) {
        const sqlContent = readFileSync(migrationPath, 'utf-8');
        const statements = sqlContent.split('--> statement-breakpoint');
        for (const statement of statements) {
          const trimmed = statement.trim();
          if (trimmed) {
            await this.sqlite.execute(trimmed);
          }
        }
      }
    } catch (error) {
      console.warn('[DatabaseService] Auto-init SQLite tables skipped or failed:', error);
    }
  }

  async onModuleDestroy() { await this.pool?.end(); this.sqlite?.close(); }
}
