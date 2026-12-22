import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { assertTotpEncryptionKey } from './auth/totp';

function resolvePublicDir(): string | null {
  const candidates = [
    resolve(__dirname, '../public'),
    resolve(process.cwd(), 'public'),
    resolve(process.cwd(), 'apps/api/public'),
  ];
  return candidates.find((candidate) => existsSync(join(candidate, 'index.html'))) ?? null;
}

async function bootstrap(): Promise<void> {
  const hasProductionDb = Boolean(process.env.DATABASE_URL?.trim());
  if (process.env.NODE_ENV === 'production' && !hasProductionDb) {
    throw new Error('DATABASE_URL is required in production. Refusing to start with a development database.');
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

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable('x-powered-by');
  const trustedProxyCidrs = (process.env.MFC_TRUSTED_PROXY_CIDRS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  if (trustedProxyCidrs.length) expressApp.set('trust proxy', trustedProxyCidrs);
  else expressApp.set('trust proxy', 1);

  const openApiConfig = new DocumentBuilder()
    .setTitle('Momken Financial Core API')
    .setDescription('Multi-company financial platform core API: guided bootstrap, authentication, TOTP MFA, session management, company-scoped RBAC with branch-level ABAC, local Ed25519 licensing, organization management, finance settings, accounting periods, chart of accounts, double-entry journals, financial reports, and tamper-evident audit logs.')
    .setVersion('0.1.0')
    .addCookieAuth('__Host-MFC.Auth', { type: 'apiKey', in: 'cookie', name: '__Host-MFC.Auth' })
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-mfc-csrf' }, 'x-mfc-csrf')
    .build();
  const document = SwaggerModule.createDocument(app, openApiConfig);
  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'Momken Financial Core — API Reference',
    swaggerOptions: {
      persistAuthorization: false,
      withCredentials: true,
    },
  });

  const publicDir = resolvePublicDir();
  if (publicDir) {
    app.useStaticAssets(publicDir, { prefix: '/console/', index: false });
    expressApp.get('/', (req: { headers?: Record<string, string | string[] | undefined> }, res: { json: (body: unknown) => void; setHeader: (k: string, v: string) => void; sendFile: (file: string) => void }) => {
      const accept = String(req.headers?.accept ?? '');
      if (accept.includes('application/json') && !accept.includes('text/html')) {
        res.json({
          service: 'momken-financial-core-api',
          status: 'ok',
          docs: '/api/docs',
          health: { live: '/api/health/live', ready: '/api/health/ready' },
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(publicDir, 'index.html'));
    });
  } else {
    expressApp.get('/', (_req: unknown, res: { json: (body: unknown) => void }) => {
      res.json({
        service: 'momken-financial-core-api',
        status: 'ok',
        docs: '/api/docs',
        health: { live: '/api/health/live', ready: '/api/health/ready' },
      });
    });
  }

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  const port = process.env.API_PORT
    ? Number(process.env.API_PORT)
    : process.env.NODE_ENV === 'production'
      ? Number(process.env.PORT ?? 8080)
      : (process.env.PORT && process.env.PORT !== '3000' ? Number(process.env.PORT) : 3001);
  await app.listen(port, '0.0.0.0');
}

bootstrap().catch((error) => {
  console.error('Failed to start Momken Financial Core API:', error);
  process.exit(1);
});
