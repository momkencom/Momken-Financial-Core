import { Body, Controller, Get, Headers, Inject, Param, ParseUUIDPipe, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthService, AuthenticatedSession } from './auth.service';
import { AuthGuard } from './auth.guard';
import { AccountsService } from '../accounts/accounts.service';

class AccountTokenDto { @IsString() @MinLength(80) @MaxLength(256) token!: string; @IsString() @MinLength(12) @MaxLength(256) password!: string; }

class MfaEnrollmentDto { @IsString() @MinLength(12) @MaxLength(256) password!: string; }
class MfaCodeDto { @IsString() @MinLength(6) @MaxLength(6) code!: string; }
class MfaRecoveryRegenerateDto { @IsString() @MinLength(12) @MaxLength(256) password!: string; @IsOptional() @IsString() @MinLength(6) @MaxLength(6) totpCode?: string; @IsOptional() @IsString() @MinLength(32) @MaxLength(40) recoveryCode?: string; }
class MfaDisableDto { @IsString() @MinLength(12) @MaxLength(256) password!: string; @IsOptional() @IsString() @MinLength(6) @MaxLength(6) totpCode?: string; @IsOptional() @IsString() @MinLength(32) @MaxLength(40) recoveryCode?: string; }

class LoginDto {
  @IsUUID() installationId!: string;
  @IsUUID() companyId!: string;
  @IsString() @MinLength(1) @MaxLength(120) username!: string;
  @IsString() @MinLength(1) @MaxLength(256) password!: string;
  @IsOptional() @IsString() @MinLength(6) @MaxLength(6) totpCode?: string;
  @IsOptional() @IsString() @MinLength(32) @MaxLength(40) recoveryCode?: string;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return decodeURIComponent(part.slice(separator + 1).trim());
  }
  return undefined;
}

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(AccountsService) private readonly accounts: AccountsService) {}

  @Post('activate')
  async activate(@Body() body: AccountTokenDto, @Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.accounts.activate(body.token, body.password);
  }

  @Post('reset-password')
  async resetPassword(@Body() body: AccountTokenDto, @Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.accounts.resetPassword(body.token, body.password);
  }

  @Get('csrf')
  csrf(@Res({ passthrough: true }) response: any): { csrfToken: string } {
    const token = this.auth.createCsrfToken();
    response.cookie(this.auth.cookieNames().csrf, token, this.auth.csrfCookieOptions());
    return { csrfToken: token };
  }

  @Post('login')
  async login(@Body() body: LoginDto, @Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    const result = await this.auth.login(body, request.ip ?? request.socket?.remoteAddress ?? 'unknown');
    response.cookie(this.auth.cookieNames().session, result.cookieValue, this.auth.sessionCookieOptions(result.expiresAt));
    return { user: result.user, expiresAt: result.expiresAt.toISOString() };
  }

  @Post('mfa/enrollment')
  @UseGuards(AuthGuard)
  async startMfaEnrollment(@Req() request: any, @Body() body: MfaEnrollmentDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.auth.startMfaEnrollment(request.auth as AuthenticatedSession, body.password);
  }

  @Post('mfa/enrollment/confirm')
  @UseGuards(AuthGuard)
  async confirmMfaEnrollment(@Req() request: any, @Body() body: MfaCodeDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.auth.confirmMfaEnrollment(request.auth as AuthenticatedSession, body.code);
  }

  @Get('mfa/status')
  @UseGuards(AuthGuard)
  mfaStatus(@Req() request: any) { return this.auth.getMfaStatus(request.auth as AuthenticatedSession); }

  @Post('mfa/recovery-codes/regenerate')
  @UseGuards(AuthGuard)
  async regenerateRecoveryCodes(@Req() request: any, @Body() body: MfaRecoveryRegenerateDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.auth.regenerateRecoveryCodes(request.auth as AuthenticatedSession, body.password, { totpCode: body.totpCode, recoveryCode: body.recoveryCode });
  }

  @Post('mfa/disable')
  @UseGuards(AuthGuard)
  async disableMfa(@Req() request: any, @Body() body: MfaDisableDto, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.auth.disableMfa(request.auth as AuthenticatedSession, body.password, { totpCode: body.totpCode, recoveryCode: body.recoveryCode });
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() request: any) {
    const session = request.auth as AuthenticatedSession | undefined;
    if (!session) throw new UnauthorizedException();
    return { user: { id: session.userId, username: session.username }, installationId: session.installationId, companyId: session.companyId };
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  sessions(@Req() request: any) { return this.auth.listSessions(request.auth as AuthenticatedSession); }

  @Post('sessions/:sessionId/revoke')
  @UseGuards(AuthGuard)
  async revokeSession(@Req() request: any, @Param('sessionId', new ParseUUIDPipe()) sessionId: string, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    await this.auth.revokeSession(request.auth as AuthenticatedSession, sessionId);
    return { revoked: true as const };
  }

  @Post('sessions/revoke-others')
  @UseGuards(AuthGuard)
  async revokeOtherSessions(@Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    return this.auth.revokeOtherSessions(request.auth as AuthenticatedSession);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  async logout(@Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    this.auth.assertCsrf(readCookie(request.headers.cookie, this.auth.cookieNames().csrf), csrfHeader);
    await this.auth.logout(request.auth as AuthenticatedSession);
    response.clearCookie(this.auth.cookieNames().session, this.auth.clearSessionCookieOptions());
    return { status: 'ok' as const };
  }
}
