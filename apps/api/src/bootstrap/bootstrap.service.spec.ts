import { ConflictException, ForbiddenException } from '@nestjs/common';
import { BootstrapService } from './bootstrap.service';

describe('BootstrapService', () => {
  const token = 'one-time-bootstrap-secret-with-sufficient-entropy';
  beforeAll(() => { process.env.MFC_BOOTSTRAP_TOKEN = token; });
  afterAll(() => { delete process.env.MFC_BOOTSTRAP_TOKEN; });
  const input = { installationName: 'Momken Finance', companyCode: 'MAIN', companyName: 'Main Company', legalEntityCode: 'LE-1', legalEntityName: 'Main Legal Entity', branchCode: 'HQ', branchName: 'Head Office', username: 'admin', password: 'A-very-strong-password-123!' };
  function createPrisma(installed = false) {
    const tx: any = { $queryRaw: jest.fn().mockResolvedValue([]),
      installation: { findFirst: jest.fn().mockResolvedValue(installed ? { id: 'existing' } : null), create: jest.fn().mockResolvedValue({ id: 'install-id' }) },
      company: { create: jest.fn().mockResolvedValue({ id: 'company-id' }) }, legalEntity: { create: jest.fn().mockResolvedValue({ id: 'entity-id' }) }, branch: { create: jest.fn().mockResolvedValue({ id: 'branch-id' }) },
      user: { create: jest.fn().mockResolvedValue({ id: 'user-id' }) }, membership: { create: jest.fn().mockResolvedValue({ id: 'membership-id' }) }, permission: { upsert: jest.fn().mockResolvedValue({}) },
      role: { create: jest.fn().mockResolvedValue({ id: 'role-id' }) }, rolePermission: { createMany: jest.fn().mockResolvedValue({ count: 18 }) }, membershipRole: { create: jest.fn().mockResolvedValue({}) }, bootstrapState: { create: jest.fn().mockResolvedValue({}) },
    };
    return { tx, prisma: { $transaction: jest.fn(async (callback: any) => callback(tx)) } };
  }
  it('creates the installation, company, initial admin and protected Administrator role atomically', async () => {
    const { prisma, tx } = createPrisma();
    const result = await new BootstrapService(prisma as any).provision(token, input);
    expect(result).toEqual({ installationId: 'install-id', companyId: 'company-id', administratorUserId: 'user-id' });
    expect(tx.role.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ name: 'Administrator', isSystem: true }) }));
    expect(tx.rolePermission.createMany).toHaveBeenCalled();
    expect(tx.membershipRole.create).toHaveBeenCalled();
    expect(tx.bootstrapState.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ consumedAt: expect.any(Date), tokenHash: expect.any(String) }) }));
  });
  it('rejects an invalid bootstrap token without touching the database', async () => {
    const { prisma } = createPrisma();
    await expect(new BootstrapService(prisma as any).provision('wrong-token', input)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('refuses to initialize a database that already contains an installation', async () => {
    const { prisma } = createPrisma(true);
    await expect(new BootstrapService(prisma as any).provision(token, input)).rejects.toBeInstanceOf(ConflictException);
  });
});
