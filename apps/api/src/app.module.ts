import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { HealthService } from './health/health.service';
import { BootstrapService } from './bootstrap/bootstrap.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { RbacController } from './rbac/rbac.controller';
import { RbacService } from './rbac/rbac.service';

@Module({ imports: [DatabaseModule], controllers: [AppController, AuthController, RbacController], providers: [HealthService, BootstrapService, AuthService, AuthGuard, RbacService] })
export class AppModule {}
