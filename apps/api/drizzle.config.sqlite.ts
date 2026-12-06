import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'sqlite', schema: './src/database/schema/sqlite.ts', out: './drizzle/sqlite', dbCredentials: { url: process.env.MFC_SQLITE_PATH ?? './data/mfc-development.sqlite' }, strict: true, verbose: true });
