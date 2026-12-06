import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';
// Prisma remains temporarily wired while application services are migrated module-by-module.
import { PrismaService } from './prisma.service';
@Global()
@Module({ providers: [DatabaseService, PrismaService], exports: [DatabaseService, PrismaService] })
export class DatabaseModule {}
