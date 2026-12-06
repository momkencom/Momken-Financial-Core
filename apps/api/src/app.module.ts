import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { HealthService } from './health/health.service';
import { BootstrapService } from './bootstrap/bootstrap.service';

@Module({ imports: [DatabaseModule], controllers: [AppController], providers: [HealthService, BootstrapService] })
export class AppModule {}
