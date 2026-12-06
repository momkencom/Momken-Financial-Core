import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface TenantScope {
  installationId: string;
  companyId: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertTenantScope(scope: TenantScope): void {
  if (!UUID_PATTERN.test(scope.installationId) || !UUID_PATTERN.test(scope.companyId)) {
    throw new BadRequestException('A valid installation and company scope is required.');
  }
}

export type ScopedOperation<T> = (transaction: Prisma.TransactionClient) => Promise<T>;
