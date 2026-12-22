import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { assertTotpEncryptionKey } from './auth/totp';

async function bootstrap(): Promise<void> {
  const hasProductionDb = Boolean(process.env.DATABASE_URL?.trim());
  if (process.env.NODE_ENV === 'production' && !hasProductionDb) {
    console.warn('[AI Studio] DATABASE_URL not set — falling back to local SQLite development mode');
    process.env.NODE_ENV = 'development';
  }
  if (process.env.NODE_ENV !== 'production') {
    let validMfaKey = true;
    try {
      assertTotpEncryptionKey(process.env.MFC_MFA_ENCRYPTION_KEY ?? '');
    } catch {
      validMfaKey = false;
    }
    if (!validMfaKey) {
      process.env.MFC_MFA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
      console.warn('[AI Studio] MFC_MFA_ENCRYPTION_KEY not set or invalid — using ephemeral development key');
    }
    if (!process.env.MFC_COOKIE_SIGNING_SECRET || Buffer.byteLength(process.env.MFC_COOKIE_SIGNING_SECRET, 'utf8') < 32) {
      process.env.MFC_COOKIE_SIGNING_SECRET = randomBytes(32).toString('hex');
      console.warn('[AI Studio] MFC_COOKIE_SIGNING_SECRET not set or too short — using ephemeral development secret');
    }
  }
  assertTotpEncryptionKey(process.env.MFC_MFA_ENCRYPTION_KEY ?? '');
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  const expressApp = app.getHttpAdapter().getInstance();
  const trustedProxyCidrs = (process.env.MFC_TRUSTED_PROXY_CIDRS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (trustedProxyCidrs.length) expressApp.set('trust proxy', trustedProxyCidrs);
  expressApp.get('/', (_req: unknown, res: { json: (body: unknown) => void }) => {
    res.json({
      service: 'momken-financial-core-api',
      status: 'ok',
      health: { live: '/api/health/live', ready: '/api/health/ready' },
    });
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = process.env.NODE_ENV === 'production' ? Number(process.env.PORT ?? 8080) : 3000;
  await app.listen(port, '0.0.0.0');
}

bootstrap().catch((error) => {
  console.error('Failed to start Momken Financial Core API:', error);
  process.exit(1);
});
