import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthService, AuthenticatedSession } from './auth.service';
import { AuthGuard } from './auth.guard';
import { AccountsService } from '../accounts/accounts.service';
import { readCookie } from '../common/cookies';

class AccountTokenDto {
  @IsString() @MinLength(80) @MaxLength(256) token!: string;
  @IsString() @MinLength(12) @MaxLength(256) password!: string;
}

class MfaEnrollmentDto {
  @IsString() @MinLength(12) @MaxLength(256) password!: string;
}

class MfaCodeDto {
  @IsString() @MinLength(6) @MaxLength(6) code!: string;
}

class MfaRecoveryRegenerateDto {
  @IsString() @MinLength(12) @MaxLength(256) password!: string;
  @IsOptional() @IsString() @MinLength(6) @MaxLength(6) totpCode?: string;
  @IsOptional() @IsString() @MinLength(32) @MaxLength(40) recoveryCode?: string;
}

class MfaDisableDto {
  @IsString() @MinLength(12) @MaxLength(256) password!: string;
  @IsOptional() @IsString() @MinLength(6) @MaxLength(6) totpCode?: string;
  @IsOptional() @IsString() @MinLength(32) @MaxLength(40) recoveryCode?: string;
}

class SwitchCompanyDto {
  @IsUUID() companyId!: string;
}

class LoginDto {
  @IsUUID() installationId!: string;
  @IsUUID() companyId!: string;
  @IsString() @MinLength(1) @MaxLength(120) username!: string;
  @IsString() @MinLength(1) @MaxLength(256) password!: string;
  @IsOptional() @IsString() @MinLength(6) @MaxLength(6) totpCode?: string;
  @IsOptional() @IsString() @MinLength(32) @MaxLength(40) recoveryCode?: string;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly accounts: AccountsService) {}

  @Post('activate')
  @ApiOperation({ summary: 'Activate an invited account using a one-time invitation token' })
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  async activate(@Body() body: AccountTokenDto, @Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.accounts.activate(body.token, body.password);
  }

  @Post('reset-password')
  @ApiOperation({ summary: 'Complete a password reset using a one-time reset token' })
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  async resetPassword(@Body() body: AccountTokenDto, @Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.accounts.resetPassword(body.token, body.password);
  }

  @Get('csrf')
  @ApiOperation({ summary: 'Issue a double-submit CSRF token and cookie' })
  csrf(@Res({ passthrough: true }) response: any): { csrfToken: string } {
    const token = this.auth.createCsrfToken();
    response.cookie(this.auth.cookieNames().csrf, token, this.auth.csrfCookieOptions());
    return { csrfToken: token };
  }

  @Post('login')
  @ApiOperation({ summary: 'Authenticate a user into an installation and company' })
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  async login(@Body() body: LoginDto, @Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    const result = await this.auth.login(body, request.ip ?? request.socket?.remoteAddress ?? 'unknown');
    response.cookie(this.auth.cookieNames().session, result.cookieValue, this.auth.sessionCookieOptions(result.expiresAt));
    return { user: result.user, expiresAt: result.expiresAt.toISOString(), session: result.session };
  }

  @Post('switch-company')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Switch active session context to another company where the user has active membership' })
  async switchCompany(@Req() request: any, @Body() body: SwitchCompanyDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    const session = request.auth as AuthenticatedSession;
    const result = await this.auth.switchCompany(session, body.companyId);
    await this.auth.logout(session);
    response.cookie(this.auth.cookieNames().session, result.cookieValue, this.auth.sessionCookieOptions(result.expiresAt));
    return { user: result.user, companyId: result.companyId, expiresAt: result.expiresAt.toISOString(), session: result.session };
  }

  @Post('session/extend')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Rotate the active session token and extend its idle expiration window' })
  async extendSession(@Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrfRequest(request, csrfHeader);
    const rawCookie = readCookie(request.headers?.cookie, this.auth.cookieNames().session);
    const result = await this.auth.extendSession(request.auth as AuthenticatedSession, rawCookie);
    response.cookie(this.auth.cookieNames().session, result.cookieValue, this.auth.sessionCookieOptions(result.expiresAt));
    return { extended: true as const, session: result.session };
  }

  @Post('mfa/enrollment')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Start TOTP MFA enrollment for the current user' })
  async startMfaEnrollment(@Req() request: any, @Body() body: MfaEnrollmentDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.auth.startMfaEnrollment(request.auth as AuthenticatedSession, body.password);
  }

  @Post('mfa/enrollment/confirm')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Confirm TOTP MFA enrollment and generate one-time recovery codes' })
  async confirmMfaEnrollment(@Req() request: any, @Body() body: MfaCodeDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.auth.confirmMfaEnrollment(request.auth as AuthenticatedSession, body.code);
  }

  @Get('mfa/status')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiOperation({ summary: 'Get MFA enrollment status and remaining recovery code count' })
  mfaStatus(@Req() request: any) { return this.auth.getMfaStatus(request.auth as AuthenticatedSession); }

  @Post('mfa/recovery-codes/regenerate')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Rotate MFA recovery codes' })
  async regenerateRecoveryCodes(@Req() request: any, @Body() body: MfaRecoveryRegenerateDto, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.setHeader('Pragma', 'no-cache');
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.auth.regenerateRecoveryCodes(request.auth as AuthenticatedSession, body.password, { totpCode: body.totpCode, recoveryCode: body.recoveryCode });
  }

  @Post('mfa/disable')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Disable MFA when not enforced by company or role policy' })
  async disableMfa(@Req() request: any, @Body() body: MfaDisableDto, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.auth.disableMfa(request.auth as AuthenticatedSession, body.password, { totpCode: body.totpCode, recoveryCode: body.recoveryCode });
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiOperation({ summary: 'Return current user session, active company, accessible companies, roles, and permissions' })
  me(@Req() request: any) {
    const session = request.auth as AuthenticatedSession | undefined;
    if (!session) throw new UnauthorizedException();
    return this.auth.getSessionContext(session);
  }

  @Get('sessions')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiOperation({ summary: 'List active sessions for the current user in the active company' })
  sessions(@Req() request: any) { return this.auth.listSessions(request.auth as AuthenticatedSession); }

  @Post('sessions/:sessionId/revoke')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Revoke another active session belonging to the current user' })
  async revokeSession(@Req() request: any, @Param('sessionId', new ParseUUIDPipe()) sessionId: string, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    await this.auth.revokeSession(request.auth as AuthenticatedSession, sessionId);
    return { revoked: true as const };
  }

  @Post('sessions/revoke-others')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Revoke all sessions except the current one' })
  async revokeOtherSessions(@Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    return this.auth.revokeOtherSessions(request.auth as AuthenticatedSession);
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  @ApiCookieAuth('__Host-MFC.Auth')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'End the current session and clear session cookie' })
  async logout(@Req() request: any, @Headers('x-mfc-csrf') csrfHeader: string, @Res({ passthrough: true }) response: any) {
    this.auth.assertCsrfRequest(request, csrfHeader);
    await this.auth.logout(request.auth as AuthenticatedSession);
    response.clearCookie(this.auth.cookieNames().session, this.auth.clearSessionCookieOptions());
    return { status: 'ok' as const };
  }
}
