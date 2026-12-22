import { generateKeyPairSync, sign } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { AccountsService } from '../accounts/accounts.service';
import { DatabaseService } from '../database/database.service';
import { OrganizationService } from '../organization/organization.service';
import { LicensingService, SignedLicensePayload } from './licensing.service';

const installationId = '11111111-1111-4111-8111-111111111111';
const companyId = '22222222-2222-4222-8222-222222222222';
const adminId = '33333333-3333-4333-8333-333333333333';
const actor = { installationId, companyId, userId: adminId, username: 'admin', sessionId: 'session' };

function signLicense(payloadObj: SignedLicensePayload, privateKeyPem: string) {
  const payload = JSON.stringify(payloadObj);
  const signature = sign(null, Buffer.from(payload, 'utf8'), privateKeyPem).toString('base64');
  return { payload, signature };
}

describe('LicensingService (Ed25519 offline verification & entitlements)', () => {
  let db: DatabaseService;
  let licensing: LicensingService;
  let org: OrganizationService;
  let accounts: AccountsService;
  let publicKeyPem: string;
  let privateKeyPem: string;

  const oldEnv = {
    nodeEnv: process.env.NODE_ENV,
    sqlitePath: process.env.MFC_SQLITE_PATH,
    pubKey: process.env.MFC_LICENSE_PUBLIC_KEY,
  };

  beforeEach(async () => {
    const pair = generateKeyPairSync('ed25519');
    publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    privateKeyPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    process.env.NODE_ENV = 'development';
    process.env.MFC_SQLITE_PATH = ':memory:';
    process.env.MFC_LICENSE_PUBLIC_KEY = publicKeyPem;

    db = new DatabaseService();
    await db.onModuleInit();
    licensing = new LicensingService(db);
    org = new OrganizationService(db, licensing);
    accounts = new AccountsService(db, licensing);

    const t = db.schema as any;
    await db.db.insert(t.installations).values({ id: installationId, name: 'Test Installation' });
    await db.db.insert(t.companies).values({ id: companyId, installationId, code: 'MAIN', name: 'Main Co' });
    await db.db.insert(t.users).values({
      id: adminId,
      installationId,
      username: 'admin',
      normalizedUsername: 'ADMIN',
      isActive: true,
    });
    const [membership] = await db.db
      .insert(t.memberships)
      .values({ installationId, companyId, userId: adminId })
      .returning();
    await db.db
      .insert(t.roles)
      .values({ id: '55555555-5555-4555-8555-555555555555', installationId, companyId, name: 'Administrator', isSystem: true });
    await db.db.insert(t.membershipRoles).values({
      installationId,
      companyId,
      membershipId: membership.id,
      roleId: '55555555-5555-4555-8555-555555555555',
    });
    const perms = ['organization.read', 'organization.manage', 'users.manage', 'audit.read'];
    await db.db.insert(t.permissions).values(perms.map((code) => ({ code, description: code, module: 'core' })));
    await db.db.insert(t.rolePermissions).values(
      perms.map((permissionCode) => ({
        installationId,
        companyId,
        roleId: '55555555-5555-4555-8555-555555555555',
        permissionCode,
      })),
    );
  });

  afterEach(async () => {
    await db.onModuleDestroy();
    if (oldEnv.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldEnv.nodeEnv;
    if (oldEnv.sqlitePath === undefined) delete process.env.MFC_SQLITE_PATH; else process.env.MFC_SQLITE_PATH = oldEnv.sqlitePath;
    if (oldEnv.pubKey === undefined) delete process.env.MFC_LICENSE_PUBLIC_KEY; else process.env.MFC_LICENSE_PUBLIC_KEY = oldEnv.pubKey;
  });

  it('verifies Ed25519 signature, enforces maxCompanies/maxActiveUsers, and rejects forged or cross-installation licenses', async () => {
    const now = Date.now();
    const valid = signLicense(
      {
        licenseId: 'LIC-2026-001',
        installationId,
        customerName: 'Momken Holding',
        edition: 'ENTERPRISE',
        keyId: 'k1',
        issuedAt: new Date(now - 60_000).toISOString(),
        expiresAt: new Date(now + 30 * 86_400_000).toISOString(),
        graceEndsAt: new Date(now + 44 * 86_400_000).toISOString(),
        maxCompanies: 2,
        maxActiveUsers: 1,
        features: ['ledger', 'audit_export'],
      },
      privateKeyPem,
    );

    // Reject forged signature
    await expect(
      licensing.installLicense(actor, { payload: valid.payload, signature: Buffer.alloc(64, 7).toString('base64') }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Reject license minted for another installation
    const wrongInstall = signLicense(
      {
        ...JSON.parse(valid.payload),
        installationId: '99999999-9999-4999-8999-999999999999',
      },
      privateKeyPem,
    );
    await expect(licensing.installLicense(actor, wrongInstall)).rejects.toBeInstanceOf(ForbiddenException);

    // Install valid license
    const status = await licensing.installLicense(actor, valid);
    expect(status.state).toBe('ACTIVE');
    expect(status.signatureVerified).toBe(true);
    expect(status.writeOperationsAllowed).toBe(true);
    expect(status.readAndExportPreserved).toBe(true);
    expect(status.entitlements.maxCompanies).toBe(2);

    // Creating 2nd company succeeds, creating 3rd fails
    await org.createCompany(actor, { code: 'SUB1', name: 'Subsidiary 1' });
    await expect(org.createCompany(actor, { code: 'SUB2', name: 'Subsidiary 2' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    // Active user limit is 1 (admin already active), so inviting blocks once limit is checked
    await expect(accounts.invite(actor, 'second.user', [])).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('transitions to EXPIRED past grace window while preserving audit log read and export', async () => {
    const now = Date.now();
    const expired = signLicense(
      {
        licenseId: 'LIC-EXP-001',
        installationId,
        customerName: 'Expired Co',
        edition: 'STANDARD',
        keyId: 'k1',
        issuedAt: new Date(now - 90 * 86_400_000).toISOString(),
        expiresAt: new Date(now - 30 * 86_400_000).toISOString(),
        graceEndsAt: new Date(now - 10 * 86_400_000).toISOString(),
        maxCompanies: 5,
        maxActiveUsers: 10,
        features: ['ledger'],
      },
      privateKeyPem,
    );

    const status = await licensing.installLicense(actor, expired);
    expect(status.state).toBe('EXPIRED');
    expect(status.writeOperationsAllowed).toBe(false);
    expect(status.readAndExportPreserved).toBe(true);

    // Write operations blocked, audit export preserved
    await expect(org.createCompany(actor, { code: 'NEW', name: 'Blocked Co' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const exported = await accounts.exportAuditEvents(actor, 'json', {});
    expect(JSON.parse(exported.body).length).toBeGreaterThanOrEqual(1);
    const chain = await accounts.verifyAuditChain(actor);
    expect(chain.verified).toBe(true);

    // Direct tampering with stored payload triggers INVALID_SIGNATURE
    const t = db.schema as any;
    await db.db
      .update(t.installationLicenses)
      .set({ signedPayload: '{"tampered":true}' })
      .where(sql`${t.installationLicenses.installationId} = ${installationId}`);
    const afterTamper = await licensing.getStatus(actor);
    expect(afterTamper.state).toBe('INVALID_SIGNATURE');
    expect(afterTamper.readAndExportPreserved).toBe(true);
  });
});
