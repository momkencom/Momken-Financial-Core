import { UnauthorizedException, ForbiddenException, HttpException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { createTotpCode, encryptTotpSecret } from './totp';

describe('AuthService', () => {
  const installationId = '11111111-1111-4111-8111-111111111111';
  const companyId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const password = 'Correct-Horse-Battery-Staple-2026!';
  const signingSecret = 'test-cookie-signing-secret-that-is-at-least-32-bytes';
  const mfaEncryptionKey = Buffer.alloc(32, 9).toString('base64');
  beforeAll(() => { process.env.MFC_COOKIE_SIGNING_SECRET = signingSecret; process.env.MFC_MFA_ENCRYPTION_KEY = mfaEncryptionKey; });
  afterAll(() => { delete process.env.MFC_COOKIE_SIGNING_SECRET; delete process.env.MFC_MFA_ENCRYPTION_KEY; });
  const salt = randomBytes(16);
  const passwordHash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;

  function fakePrisma(user: any = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, memberships: [{ id: 'membership', isActive: true }] }) {
    const tx: any = {
      user: { findUnique: jest.fn().mockResolvedValue(user), update: jest.fn().mockResolvedValue({ failedLoginCount: 1 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      session: { create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'session', ...data })), findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      mfaRecoveryCode: { createMany: jest.fn().mockResolvedValue({ count: 10 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }), count: jest.fn().mockResolvedValue(8) },
      auditEvent: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([{ attempts: 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(0),
      company: { findFirst: jest.fn().mockResolvedValue({ mfaRequired: false }) },
      membership: { findFirst: jest.fn().mockResolvedValue({ id: 'membership', isActive: true, user: { id: userId, username: 'admin', isActive: true } }) },
    };
    const prisma: any = { withTenantScope: jest.fn(async (_scope: any, fn: any) => fn(tx)) };
    return { prisma, tx };
  }

  it('creates a database-hashed session after validating the password and active company membership', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    const result = await service.login({ installationId, companyId, username: 'admin', password });
    expect(result.user).toEqual({ id: userId, username: 'admin' });
    expect(tx.session.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ installationId, companyId, userId, tokenHash: expect.any(String), expiresAt: expect.any(Date) }) }));
    expect(result.cookieValue).toContain('.');
  });

  it('requires a valid TOTP before creating a session for an MFA-enabled user', async () => {
    const now = Date.now();
    const secret = 'JBSWY3DPEHPK3PXP';
    const user = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, sessionVersion: 0, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret(secret, mfaEncryptionKey), mfaLastTotpStep: null, memberships: [{ id: 'membership', isActive: true }] };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password })).rejects.toBeInstanceOf(UnauthorizedException);
    const result = await service.login({ installationId, companyId, username: 'admin', password, totpCode: createTotpCode(secret, now) });
    expect(result.user.id).toBe(userId);
    expect(tx.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: userId, mfaEnabled: true }), data: expect.objectContaining({ mfaLastTotpStep: expect.any(BigInt) }) }));
  });

  it('blocks login when the company requires MFA but the user is not enrolled', async () => {
    const { prisma, tx } = fakePrisma();
    tx.company.findFirst.mockResolvedValue({ mfaRequired: true });
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.session.create).not.toHaveBeenCalled();
  });

  it('blocks login when an assigned role requires MFA but the user is not enrolled', async () => {
    const user = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, mfaEnabled: false, memberships: [{ id: 'membership', roleLinks: [{ role: { mfaRequired: true } }] }] };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.session.create).not.toHaveBeenCalled();
  });

  it('rejects a replayed TOTP step and does not create a second session', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const user = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, sessionVersion: 0, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret(secret, mfaEncryptionKey), mfaLastTotpStep: BigInt(Math.floor(Date.now() / 30000)), memberships: [{ id: 'membership', isActive: true }] };
    const { prisma, tx } = fakePrisma(user);
    tx.user.updateMany.mockResolvedValue({ count: 0 });
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password, totpCode: createTotpCode(secret) })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.session.create).not.toHaveBeenCalled();
  });

  it('rejects simultaneous TOTP and recovery-code credentials', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const user = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret(secret, mfaEncryptionKey), memberships: [{ id: 'membership', isActive: true }] };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password, totpCode: createTotpCode(secret), recoveryCode: '0123456789abcdef0123456789abcdef' })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.session.create).not.toHaveBeenCalled();
    expect(tx.mfaRecoveryCode.updateMany).not.toHaveBeenCalled();
  });

  it('counts invalid MFA attempts toward the existing account lockout threshold', async () => {
    const user = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 4, lockedUntil: null, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret('JBSWY3DPEHPK3PXP', mfaEncryptionKey), memberships: [{ id: 'membership', isActive: true }] };
    const { prisma, tx } = fakePrisma(user);
    tx.user.update.mockResolvedValueOnce({ failedLoginCount: 5 }).mockResolvedValueOnce({});
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password, totpCode: '000000' })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.user.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { lockedUntil: expect.any(Date) } }));
  });

  it('consumes a recovery code exactly once during login', async () => {
    const code = '0123456789abcdef0123456789abcdef';
    const user = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, sessionVersion: 0, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret('JBSWY3DPEHPK3PXP', mfaEncryptionKey), mfaLastTotpStep: null, memberships: [{ id: 'membership', isActive: true }] };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    const result = await service.login({ installationId, companyId, username: 'admin', password, recoveryCode: code });
    expect(result.user.id).toBe(userId);
    expect(tx.mfaRecoveryCode.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ installationId, userId, usedAt: null }), data: { usedAt: expect.any(Date) } }));
  });

  it('reports MFA status and the remaining one-time recovery code count', async () => {
    const { prisma, tx } = fakePrisma({ id: userId, mfaEnabled: true });
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.getMfaStatus(actor)).resolves.toEqual({ enabled: true, remainingRecoveryCodes: 8 });
  });

  it('disables MFA only after password and fresh TOTP verification and invalidates sessions', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const currentStep = Math.floor(Date.now() / 30000);
    const user = { id: userId, passwordHash, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret(secret, mfaEncryptionKey), mfaLastTotpStep: BigInt(currentStep - 1) };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.disableMfa(actor, password, { totpCode: createTotpCode(secret) })).resolves.toEqual({ disabled: true });
    expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ mfaEnabled: false, mfaSecretEncrypted: null, sessionVersion: { increment: 1 } }) }));
    expect(tx.mfaRecoveryCode.updateMany).toHaveBeenCalled();
  });

  it('prevents disabling MFA while company-wide MFA is mandatory', async () => { const user = { id: userId, passwordHash, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret('JBSWY3DPEHPK3PXP', mfaEncryptionKey), mfaLastTotpStep: null, memberships: [] }; const { prisma, tx } = fakePrisma(user); tx.company.findFirst.mockResolvedValue({ mfaRequired: true }); const service = new AuthService(prisma); const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' }; await expect(service.disableMfa(actor, password, { totpCode: createTotpCode('JBSWY3DPEHPK3PXP') })).rejects.toBeInstanceOf(ForbiddenException); expect(tx.user.update).not.toHaveBeenCalled(); });

  it('allows disabling MFA with a valid one-time recovery code', async () => {
    const recoveryCode = '0123456789abcdef0123456789abcdef';
    const user = { id: userId, passwordHash, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret('JBSWY3DPEHPK3PXP', mfaEncryptionKey), mfaLastTotpStep: null };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.disableMfa(actor, password, { recoveryCode })).resolves.toEqual({ disabled: true });
    expect(tx.mfaRecoveryCode.updateMany).toHaveBeenCalled();
    expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ mfaEnabled: false, sessionVersion: { increment: 1 } }) }));
  });

  it('rotates recovery codes only after password and fresh TOTP verification', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const user = { id: userId, passwordHash, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret(secret, mfaEncryptionKey), mfaLastTotpStep: null };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    const result = await service.regenerateRecoveryCodes(actor, password, { totpCode: createTotpCode(secret) });
    expect(result.recoveryCodes).toHaveLength(10);
    expect(tx.mfaRecoveryCode.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { installationId, userId, usedAt: null }, data: { usedAt: expect.any(Date) } }));
    expect(tx.mfaRecoveryCode.createMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.arrayContaining([expect.objectContaining({ installationId, userId, codeHash: expect.any(String) })]) }));
    expect(tx.auditEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'auth.mfa.recovery_codes_regenerated' }) }));
  });

  it('rejects recovery-code regeneration without exactly one MFA credential', async () => {
    const user = { id: userId, passwordHash, mfaEnabled: true, mfaSecretEncrypted: encryptTotpSecret('JBSWY3DPEHPK3PXP', mfaEncryptionKey) };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.regenerateRecoveryCodes(actor, password, {})).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.mfaRecoveryCode.createMany).not.toHaveBeenCalled();
  });

  it('starts MFA enrollment with encrypted pending secret and provisioning URI', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    const result = await service.startMfaEnrollment(actor, password);
    expect(result.secret).toMatch(/^[A-Z2-7]+$/);
    expect(result.provisioningUri).toContain('otpauth://totp/');
    expect(tx.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: userId }, data: expect.objectContaining({ mfaPendingSecretEncrypted: expect.any(String), mfaPendingExpiresAt: expect.any(Date) }) }));
    expect(tx.user.update.mock.calls[0][0].data.mfaPendingSecretEncrypted).not.toContain(result.secret);
  });

  it('requires the current password before beginning MFA enrollment', async () => {
    const { prisma } = fakePrisma();
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.startMfaEnrollment(actor, 'incorrect-password')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('enables MFA only after confirming a valid TOTP and returns one-time recovery codes', async () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const user = { id: userId, installationId, username: 'admin', isActive: true, sessionVersion: 0, mfaEnabled: false, mfaPendingSecretEncrypted: encryptTotpSecret(secret, mfaEncryptionKey), mfaPendingExpiresAt: new Date(Date.now() + 600000) };
    const { prisma, tx } = fakePrisma(user);
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    const result = await service.confirmMfaEnrollment(actor, createTotpCode(secret));
    expect(result.recoveryCodes).toHaveLength(10);
    expect(tx.mfaRecoveryCode.createMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.arrayContaining([expect.objectContaining({ installationId, userId, codeHash: expect.any(String) })]) }));
    expect(tx.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: userId, mfaEnabled: false }), data: expect.objectContaining({ mfaEnabled: true, sessionVersion: { increment: 1 } }) }));
  });

  it('commits failed-password counters before returning an authentication error', async () => {
    const { prisma, tx } = fakePrisma();
    let committed = false;
    let rolledBack = false;
    prisma.withTenantScope.mockImplementation(async (_scope: any, operation: any) => {
      try { const result = await operation(tx); committed = true; return result; }
      catch (error) { rolledBack = true; throw error; }
    });
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password: 'incorrect-password' })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(committed).toBe(true);
    expect(rolledBack).toBe(false);
    expect(tx.user.update).toHaveBeenCalled();
  });

  it('rejects invalid passwords and increments the persistent failed-login counter', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password: 'incorrect-password' })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.user.update).toHaveBeenCalled();
  });

  it('rejects locked accounts before creating a session', async () => {
    const { prisma, tx } = fakePrisma({ id: userId, installationId, passwordHash, isActive: true, failedLoginCount: 5, lockedUntil: new Date(Date.now() + 60000), memberships: [{ id: 'membership', isActive: true }] });
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.session.create).not.toHaveBeenCalled();
  });




  it('does not lock an account when the requested company has no active membership', async () => {
    const { prisma, tx } = fakePrisma({ id: userId, installationId, passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, memberships: [] });
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password: 'wrong-password' }, '198.51.100.22')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('locks the account exactly when the persisted failure counter reaches five', async () => {
    const { prisma, tx } = fakePrisma({ id: userId, installationId, passwordHash, isActive: true, failedLoginCount: 4, lockedUntil: null, memberships: [{ id: 'membership', isActive: true }] });
    tx.user.update.mockResolvedValueOnce({ failedLoginCount: 5 }).mockResolvedValueOnce({});
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password: 'wrong-password' }, '198.51.100.21')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.user.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { lockedUntil: expect.any(Date) } }));
  });

  it('limits repeated login attempts from the same client IP', async () => {
    const { prisma, tx } = fakePrisma({ id: userId, installationId, passwordHash, isActive: true, failedLoginCount: 5, lockedUntil: new Date(Date.now() + 60000), memberships: [{ id: 'membership', isActive: true }] });
    let persistedAttempts = 0;
    tx.$queryRaw.mockImplementation(async () => [{ attempts: ++persistedAttempts }]);
    const service = new AuthService(prisma);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(service.login({ installationId, companyId, username: 'admin', password: 'bad-password' }, '198.51.100.20')).rejects.toBeInstanceOf(UnauthorizedException);
    }
    await expect(service.login({ installationId, companyId, username: 'admin', password: 'bad-password' }, '198.51.100.20')).rejects.toMatchObject({ status: 429 });
  });

  it('persists login rate limits in PostgreSQL instead of process memory', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    await service.login({ installationId, companyId, username: 'admin', password }, '198.51.100.55');
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(prisma.withTenantScope).toHaveBeenCalledTimes(2);
  });

  it('rejects login when the database-backed IP counter exceeds the threshold', async () => {
    const { prisma, tx } = fakePrisma();
    tx.$queryRaw.mockResolvedValue([{ attempts: 6 }]);
    const service = new AuthService(prisma);
    await expect(service.login({ installationId, companyId, username: 'admin', password }, '198.51.100.56')).rejects.toMatchObject({ status: 429 });
    expect(tx.user.findUnique).not.toHaveBeenCalled();
  });

  it('lists only the current user sessions and marks the current session', async () => {
    const { prisma, tx } = fakePrisma();
    tx.session.findMany.mockResolvedValue([{ id: 'session-current', createdAt: new Date(), expiresAt: new Date(), revokedAt: null }]);
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    const result = await service.listSessions(actor);
    expect(result[0].isCurrent).toBe(true);
    expect(tx.session.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ installationId, companyId, userId }) }));
  });

  it('revokes a selected session only within the current user and company', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await service.revokeSession(actor, 'session-other');
    expect(tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'session-other', installationId, companyId, userId, revokedAt: null }, data: { revokedAt: expect.any(Date) } }));
  });

  it('prevents revoking the current session through the session manager', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.revokeSession(actor, 'session-current')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.session.updateMany).not.toHaveBeenCalled();
  });

  it('returns not found when the requested session is not owned by the current user', async () => {
    const { prisma, tx } = fakePrisma();
    tx.session.updateMany.mockResolvedValue({ count: 0 });
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await expect(service.revokeSession(actor, 'session-foreign')).rejects.toMatchObject({ status: 404 });
  });

  it('revokes all other active sessions without revoking the current session', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    const actor = { installationId, companyId, userId, username: 'admin', sessionId: 'session-current' };
    await service.revokeOtherSessions(actor);
    expect(tx.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { installationId, companyId, userId, id: { not: 'session-current' }, revokedAt: null }, data: { revokedAt: expect.any(Date) } }));
  });

  it('rejects a validly signed cookie when its database session is revoked or expired', async () => {
    const { prisma, tx } = fakePrisma();
    tx.session.findFirst.mockResolvedValue(null);
    const service = new AuthService(prisma);
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    await expect(service.authenticate(login.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects sessions created before the account security version changed', async () => {
    const { prisma, tx } = fakePrisma();
    const service = new AuthService(prisma);
    const login = await service.login({ installationId, companyId, username: 'admin', password });
    tx.session.findFirst.mockResolvedValue({ sessionVersion: 0, user: { username: 'admin', sessionVersion: 1 } });
    await expect(service.authenticate(login.cookieValue)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects invalid cookie signatures before database access', async () => {
    const { prisma } = fakePrisma();
    const service = new AuthService(prisma);
    await expect(service.authenticate('tampered.cookie')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.withTenantScope).not.toHaveBeenCalled();
  });

  it('rejects CSRF token mismatches', () => {
    const service = new AuthService(fakePrisma().prisma);
    expect(() => service.assertCsrf('cookie-token', 'different-token')).toThrow(ForbiddenException);
  });
});
