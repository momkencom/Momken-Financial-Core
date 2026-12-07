import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';

const admin = new Pool({ connectionString: process.env.MFC_TEST_ADMIN_URL });
const runtime = new Pool({ connectionString: process.env.MFC_TEST_RUNTIME_URL });
const installationId = randomUUID();
const companyA = randomUUID();
const companyB = randomUUID();

try {
  await admin.query('INSERT INTO installations (id, name) VALUES ($1, $2)', [installationId, 'RLS Test Installation']);
  await admin.query(
    'INSERT INTO companies (id, installation_id, code, name) VALUES ($1, $2, $3, $4), ($5, $2, $6, $7)',
    [companyA, installationId, 'A', 'Company A', companyB, 'B', 'Company B'],
  );

  const identity = await runtime.query('SELECT current_user AS role');
  assert.equal(identity.rows[0].role, 'mfc_runtime');
  const noScope = await runtime.query('SELECT id FROM companies');
  assert.equal(noScope.rowCount, 0);

  const client = await runtime.connect();
  let scoped;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('mfc.installation_id', $1, true)", [installationId]);
    await client.query("SELECT set_config('mfc.company_id', $1, true)", [companyA]);
    scoped = await client.query('SELECT id FROM companies ORDER BY id');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  assert.deepEqual(scoped.rows.map((row) => row.id), [companyA]);

  const deniedClient = await runtime.connect();
  try {
    await deniedClient.query('BEGIN');
    await deniedClient.query("SELECT set_config('mfc.installation_id', $1, true)", [installationId]);
    await deniedClient.query("SELECT set_config('mfc.company_id', $1, true)", [companyA]);
    await assert.rejects(
      deniedClient.query(
        'INSERT INTO companies (id, installation_id, code, name) VALUES ($1, $2, $3, $4)',
        ['dddddddd-dddd-4ddd-8ddd-dddddddddddd', installationId, 'C', 'Cross-company attempt'],
      ),
      (error) => error?.code === '42501',
    );
    await deniedClient.query('ROLLBACK');
  } catch (error) {
    try { await deniedClient.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    deniedClient.release();
  }

  const permissions = await runtime.query('SELECT count(*)::int AS count FROM permissions');
  assert.equal(permissions.rows[0].count, 18);
  const role = await admin.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1', ['mfc_runtime']);
  assert.equal(role.rows[0].rolsuper, false);
  assert.equal(role.rows[0].rolbypassrls, false);
  console.log('PASS: runtime role, fail-closed scope, company RLS, cross-company write denial');
} finally {
  await admin.query('DELETE FROM installations WHERE id = $1', [installationId]).catch(() => {});
  await runtime.end();
  await admin.end();
}
