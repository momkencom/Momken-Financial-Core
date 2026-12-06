import { UnauthorizedException, ForbiddenException, HttpException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { createHash, randomBytes, scryptSync } from 'node:crypto';

describe('AuthService', () => {
  const installationId = '11111111-1111-4111-8111-111111111111';
  const companyId = '22222222-2222-4222-8222-222222222222';
  const userId = '33333333-3333-4333-8333-333333333333';
  const password = 'Correct-Horse-Battery-Staple-2026!';
  const signingSecret = 'test-cookie-signing-secret-that-is-at-least-32-bytes';
  beforeAll(() => { process.env.MFC_COOKIE_SIGNING_SECRET = signingSecret; });
  afterAll(() => { delete process.env.MFC_COOKIE_SIGNING_SECRET; });
  const salt = randomBytes(16);
  const passwordHash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;

  function fakePrisma(user: any = { id: userId, installationId, username: 'admin', passwordHash, isActive: true, failedLoginCount: 0, lockedUntil: null, memberships: [{ id: 'membership', isActive: true }] }) {
    const tx: any = {
      user: { findUnique: jest.fn().mockResolvedValue(user), update: jest.fn().mockResolvedValue({ failedLoginCount: 1 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      session: { create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'session', ...data })), findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditEvent: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([{ attempts: 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(0),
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
