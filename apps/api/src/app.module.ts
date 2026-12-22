import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { HealthService } from './health/health.service';
import { BootstrapController } from './bootstrap/bootstrap.controller';
import { BootstrapService } from './bootstrap/bootstrap.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { RbacController } from './rbac/rbac.controller';
import { RbacService } from './rbac/rbac.service';
import { AccountsController } from './accounts/accounts.controller';
import { AccountsService } from './accounts/accounts.service';
import { OrganizationController } from './organization/organization.controller';
import { OrganizationService } from './organization/organization.service';
import { FinanceController } from './finance/finance.controller';
import { FinanceService } from './finance/finance.service';
import { LedgerController } from './ledger/ledger.controller';
import { LedgerService } from './ledger/ledger.service';
import { LicensingController } from './licensing/licensing.controller';
import { LicensingService } from './licensing/licensing.service';
import { BusinessPartnersController } from './business-partners/business-partners.controller';
import { BusinessPartnersService } from './business-partners/business-partners.service';

@Module({
  imports: [DatabaseModule],
  controllers: [
    AppController,
    BootstrapController,
    AuthController,
    RbacController,
    AccountsController,
    OrganizationController,
    FinanceController,
    LedgerController,
    LicensingController,
    BusinessPartnersController,
  ],
  providers: [
    HealthService,
    BootstrapService,
    AuthService,
    AuthGuard,
    RbacService,
    AccountsService,
    OrganizationService,
    FinanceService,
    LedgerService,
    LicensingService,
    BusinessPartnersService,
  ],
})
export class AppModule {}
