import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
const admin = new PrismaClient({ datasourceUrl: process.env.MFC_TEST_ADMIN_URL });
const runtime = new PrismaClient({ datasourceUrl: process.env.MFC_TEST_RUNTIME_URL });
const installationId = randomUUID();
const companyA = randomUUID();
const companyB = randomUUID();
try {
  await admin.$executeRaw`INSERT INTO installations (id, name) VALUES (${installationId}::uuid, 'RLS Test Installation')`;
  await admin.$executeRaw`INSERT INTO companies (id, installation_id, code, name) VALUES (${companyA}::uuid, ${installationId}::uuid, 'A', 'Company A'), (${companyB}::uuid, ${installationId}::uuid, 'B', 'Company B')`;
  const identity = await runtime.$queryRaw`SELECT current_user AS role`;
  assert.equal(identity[0].role, 'mfc_runtime');
  const noScope = await runtime.$queryRaw`SELECT id FROM companies`;
  assert.equal(noScope.length, 0);
  const scoped = await runtime.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('mfc.installation_id', ${installationId}, true)`;
    await tx.$queryRaw`SELECT set_config('mfc.company_id', ${companyA}, true)`;
    return tx.$queryRaw`SELECT id FROM companies ORDER BY id`;
  });
  assert.deepEqual(scoped.map((row) => row.id), [companyA]);
  await assert.rejects(runtime.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('mfc.installation_id', ${installationId}, true)`;
    await tx.$queryRaw`SELECT set_config('mfc.company_id', ${companyA}, true)`;
    await tx.$executeRaw`INSERT INTO companies (id, installation_id, code, name) VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid, ${installationId}::uuid, 'C', 'Cross-company attempt')`;
  }), (error) => error?.meta?.code === '42501');
  const permissions = await runtime.$queryRaw`SELECT count(*)::int AS count FROM permissions`;
  assert.equal(permissions[0].count, 18);
  const role = await admin.$queryRaw`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'mfc_runtime'`;
  assert.equal(role[0].rolsuper, false);
  assert.equal(role[0].rolbypassrls, false);
  console.log('PASS: runtime role, fail-closed scope, company RLS, cross-company write denial');
} finally {
  await runtime.$disconnect();
  await admin.$disconnect();
}
