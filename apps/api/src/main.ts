import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { assertTotpEncryptionKey } from './auth/totp';

async function bootstrap(): Promise<void> {
  assertTotpEncryptionKey(process.env.MFC_MFA_ENCRYPTION_KEY ?? '');
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix('api');
  const trustedProxyCidrs = (process.env.MFC_TRUSTED_PROXY_CIDRS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (trustedProxyCidrs.length) app.getHttpAdapter().getInstance().set('trust proxy', trustedProxyCidrs);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 8080), '0.0.0.0');
}

void bootstrap();
