import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { BootstrapService, BootstrapInput } from './bootstrap.service';

async function main(): Promise<void> {
  const names = ['MFC_BOOTSTRAP_TOKEN', 'MFC_INSTALLATION_NAME', 'MFC_COMPANY_CODE', 'MFC_COMPANY_NAME', 'MFC_LEGAL_ENTITY_CODE', 'MFC_LEGAL_ENTITY_NAME', 'MFC_BRANCH_CODE', 'MFC_BRANCH_NAME', 'MFC_ADMIN_USERNAME', 'MFC_ADMIN_PASSWORD'] as const;
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const input: BootstrapInput = {
      installationName: process.env.MFC_INSTALLATION_NAME!, companyCode: process.env.MFC_COMPANY_CODE!, companyName: process.env.MFC_COMPANY_NAME!,
      legalEntityCode: process.env.MFC_LEGAL_ENTITY_CODE!, legalEntityName: process.env.MFC_LEGAL_ENTITY_NAME!, branchCode: process.env.MFC_BRANCH_CODE!,
      branchName: process.env.MFC_BRANCH_NAME!, username: process.env.MFC_ADMIN_USERNAME!, password: process.env.MFC_ADMIN_PASSWORD!,
    };
    const result = await app.get(BootstrapService).provision(process.env.MFC_BOOTSTRAP_TOKEN!, input);
    process.stdout.write(`Initial provisioning completed. Installation: ${result.installationId}; company: ${result.companyId}; administrator: ${result.administratorUserId}\n`);
  } finally { await app.close(); }
}

void main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : 'Bootstrap failed'}\n`); process.exitCode = 1; });
