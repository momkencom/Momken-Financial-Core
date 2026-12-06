import { BadRequestException } from '@nestjs/common';
import { PrismaService } from './prisma.service';

describe('PrismaService tenant scope', () => {
  const installationId = '11111111-1111-4111-8111-111111111111';
  const companyId = '22222222-2222-4222-8222-222222222222';

  it('rejects missing or malformed tenant identifiers before opening a transaction', async () => {
    const prisma = new PrismaService();
    const transaction = jest.spyOn(prisma, '$transaction');
    await expect(prisma.withTenantScope({ installationId: 'bad', companyId }, async () => true))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
    await prisma.$disconnect();
  });

  it('sets both tenant identifiers transaction-locally before invoking the operation', async () => {
    const prisma = new PrismaService();
    const queryRaw = jest.fn().mockResolvedValue([{ set_config: 'ok' }]);
    const fakeTransaction = { $queryRaw: queryRaw };
    jest.spyOn(prisma, '$transaction').mockImplementation(async (callback: (tx: any) => Promise<any>) => callback(fakeTransaction));
    const operation = jest.fn().mockResolvedValue('scoped-result');

    await expect(prisma.withTenantScope({ installationId, companyId }, operation)).resolves.toBe('scoped-result');
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(operation).toHaveBeenCalledWith(fakeTransaction);
    await prisma.$disconnect();
  });
});
