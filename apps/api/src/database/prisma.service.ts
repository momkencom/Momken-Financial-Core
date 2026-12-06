import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { assertTenantScope, ScopedOperation, TenantScope } from './tenant-scope';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async withTenantScope<T>(scope: TenantScope, operation: ScopedOperation<T>): Promise<T> {
    assertTenantScope(scope);
    return this.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT set_config('mfc.installation_id', ${scope.installationId}, true)`;
      await transaction.$queryRaw`SELECT set_config('mfc.company_id', ${scope.companyId}, true)`;
      return operation(transaction);
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
