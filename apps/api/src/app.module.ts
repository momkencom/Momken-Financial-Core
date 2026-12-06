import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { HealthService } from './health/health.service';
import { BootstrapService } from './bootstrap/bootstrap.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';

@Module({ imports: [DatabaseModule], controllers: [AppController, AuthController], providers: [HealthService, BootstrapService, AuthService, AuthGuard] })
export class AppModule {}
