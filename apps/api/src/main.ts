import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { assertTotpEncryptionKey } from './auth/totp';

async function bootstrap(): Promise<void> {
  if (!process.env.MFC_MFA_ENCRYPTION_KEY) {
    process.env.MFC_MFA_ENCRYPTION_KEY = Buffer.from('momken-financial-core-dev-key32!').toString('base64');
  }
  if (!process.env.MFC_COOKIE_SIGNING_SECRET) {
    process.env.MFC_COOKIE_SIGNING_SECRET = 'momken-financial-core-cookie-signing-secret-dev-32bytes!';
  }

  assertTotpEncryptionKey(process.env.MFC_MFA_ENCRYPTION_KEY);
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.setGlobalPrefix('api', { exclude: ['/'] });
  const trustedProxyCidrs = (process.env.MFC_TRUSTED_PROXY_CIDRS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (trustedProxyCidrs.length) app.getHttpAdapter().getInstance().set('trust proxy', trustedProxyCidrs);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = 3000;
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
