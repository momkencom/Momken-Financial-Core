import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { HealthService } from './health/health.service';

@Module({ imports: [DatabaseModule], controllers: [AppController], providers: [HealthService] })
export class AppModule {}
