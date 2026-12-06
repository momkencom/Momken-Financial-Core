import { ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { PrismaService } from '../database/prisma.service';

const scrypt = promisify(scryptCallback);
const SESSION_SECONDS = 12 * 60 * 60;
const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const COOKIE_NAME = '__Host-MFC.Auth';
const CSRF_COOKIE_NAME = '__Host-MFC.CSRF';
const DUMMY_SALT = Buffer.from('mfc-auth-dummy-salt-2026');
const DUMMY_HASH = Buffer.from('6a'.repeat(64), 'hex');

export interface LoginInput { installationId: string; companyId: string; username: string; password: string }
export interface AuthenticatedSession { installationId: string; companyId: string; userId: string; username: string; sessionId: string }
interface CookiePayload { v: 1; i: string; c: string; u: string; t: string }

@Injectable()
export class AuthService {
  private readonly ipAttempts = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly prisma: PrismaService) {}
  private get signingSecret(): string { return process.env.MFC_COOKIE_SIGNING_SECRET ?? ''; }

  async login(input: LoginInput, clientIp = 'unknown'): Promise<{ cookieValue: string; user: { id: string; username: string }; expiresAt: Date }> {
    this.assertSigningSecret();
    this.consumeIpAttempt(clientIp);
    const username = input.username.trim();
    if (!username || username.length > 120 || input.password.length > 256) throw new UnauthorizedException('Invalid credentials.');
    return this.prisma.withTenantScope({ installationId: input.installationId, companyId: input.companyId }, async (tx: any) => {
      const user = await tx.user.findUnique({
        where: { installationId_normalizedUsername: { installationId: input.installationId, normalizedUsername: username.toUpperCase() } },
        include: { memberships: { where: { companyId: input.companyId, isActive: true }, select: { id: true } } },
      });
      const [validPassword] = await Promise.all([this.verifyPassword(input.password, user?.passwordHash)]);
      const now = new Date();
      if (!user || !user.isActive || !user.memberships.length || (user.lockedUntil && user.lockedUntil > now) || !validPassword) {
        if (user && user.isActive && user.memberships.length > 0 && (!user.lockedUntil || user.lockedUntil <= now) && !validPassword) {
          const updatedUser = await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: { increment: 1 } }, select: { failedLoginCount: true } });
          if (updatedUser.failedLoginCount >= LOCKOUT_THRESHOLD) {
            await tx.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(now.getTime() + LOCKOUT_MS) } });
          }
        }
        throw new UnauthorizedException('Invalid credentials.');
      }
      await tx.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
      this.ipAttempts.delete(clientIp);
      const rawToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000);
      const session = await tx.session.create({ data: { installationId: input.installationId, companyId: input.companyId, userId: user.id, tokenHash: this.hash(rawToken), sessionVersion: user.sessionVersion ?? 0, expiresAt } });
      const payload: CookiePayload = { v: 1, i: input.installationId, c: input.companyId, u: user.id, t: rawToken };
      return { cookieValue: this.signPayload(payload), user: { id: user.id, username: user.username }, expiresAt };
    });
  }

  async authenticate(cookieValue: string | undefined): Promise<AuthenticatedSession> {
    this.assertSigningSecret();
    const payload = this.readPayload(cookieValue);
    return this.prisma.withTenantScope({ installationId: payload.i, companyId: payload.c }, async (tx: any) => {
      const now = new Date();
      const session = await tx.session.findFirst({ where: { installationId: payload.i, companyId: payload.c, userId: payload.u, tokenHash: this.hash(payload.t), revokedAt: null, expiresAt: { gt: now }, user: { isActive: true, memberships: { some: { companyId: payload.c, isActive: true } } } }, include: { user: { select: { username: true, sessionVersion: true } } } });
      if (!session || session.sessionVersion !== session.user.sessionVersion) throw new UnauthorizedException('Session is invalid or expired.');
      return { installationId: payload.i, companyId: payload.c, userId: payload.u, username: session.user.username, sessionId: session.id };
    });
  }

  async logout(session: AuthenticatedSession): Promise<void> {
    await this.prisma.withTenantScope({ installationId: session.installationId, companyId: session.companyId }, async (tx: any) => {
      await tx.session.updateMany({ where: { id: session.sessionId, installationId: session.installationId, companyId: session.companyId, userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
  }

  assertCsrf(cookieToken: string | undefined, headerToken: string | undefined): void {
    if (!cookieToken || !headerToken || cookieToken.length < 32 || headerToken.length !== cookieToken.length) throw new ForbiddenException('CSRF validation failed.');
    const a = Buffer.from(cookieToken); const b = Buffer.from(headerToken);
    if (!timingSafeEqual(a, b)) throw new ForbiddenException('CSRF validation failed.');
  }

  createCsrfToken(): string { return randomBytes(32).toString('base64url'); }
  cookieNames(): { session: string; csrf: string } { return { session: COOKIE_NAME, csrf: CSRF_COOKIE_NAME }; }
  sessionCookieOptions(expiresAt: Date): Record<string, unknown> { return { httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: expiresAt }; }
  csrfCookieOptions(): Record<string, unknown> { return { httpOnly: false, secure: true, sameSite: 'strict', path: '/', maxAge: 10 * 60 * 1000 }; }
  clearSessionCookieOptions(): Record<string, unknown> { return { httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: new Date(0) }; }

  private consumeIpAttempt(clientIp: string): void {
    const now = Date.now();
    const key = clientIp.slice(0, 128) || 'unknown';
    const current = this.ipAttempts.get(key);
    if (!current || current.resetAt <= now) {
      if (this.ipAttempts.size > 10000) for (const [ip, entry] of this.ipAttempts) if (entry.resetAt <= now) this.ipAttempts.delete(ip);
      this.ipAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
      return;
    }
    if (current.count >= 5) throw new HttpException('Too many login attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    current.count += 1;
  }

  private assertSigningSecret(): void { if (Buffer.byteLength(this.signingSecret, 'utf8') < 32) throw new Error('MFC_COOKIE_SIGNING_SECRET must contain at least 32 bytes.'); }
  private hash(value: string): string { return createHash('sha256').update(value).digest('hex'); }
  private signPayload(payload: CookiePayload): string {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', this.signingSecret).update(body).digest('base64url');
    return `${body}.${signature}`;
  }
  private readPayload(value: string | undefined): CookiePayload {
    if (!value || value.length > 2048) throw new UnauthorizedException('Authentication required.');
    const [body, signature, extra] = value.split('.');
    if (!body || !signature || extra !== undefined) throw new UnauthorizedException('Invalid session cookie.');
    const expected = createHmac('sha256', this.signingSecret).update(body).digest();
    let actual: Buffer;
    try { actual = Buffer.from(signature, 'base64url'); } catch { throw new UnauthorizedException('Invalid session cookie.'); }
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new UnauthorizedException('Invalid session cookie.');
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as CookiePayload;
      if (payload.v !== 1 || !this.isUuid(payload.i) || !this.isUuid(payload.c) || !this.isUuid(payload.u) || typeof payload.t !== 'string' || payload.t.length < 32) throw new Error('invalid');
      return payload;
    } catch { throw new UnauthorizedException('Invalid session cookie.'); }
  }
  private isUuid(value: unknown): value is string { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
  private async verifyPassword(password: string, encoded: string | null | undefined): Promise<boolean> {
    let salt = DUMMY_SALT; let expected = DUMMY_HASH;
    if (encoded) {
      const parts = encoded.split('$');
      if (parts.length === 3 && parts[0] === 'scrypt' && /^[0-9a-f]{32}$/i.test(parts[1]) && /^[0-9a-f]{128}$/i.test(parts[2])) { salt = Buffer.from(parts[1], 'hex'); expected = Buffer.from(parts[2], 'hex'); }
    }
    const derived = await scrypt(password, salt, 64) as Buffer;
    const matches = timingSafeEqual(derived, expected);
    return Boolean(encoded && matches);
  }
}
