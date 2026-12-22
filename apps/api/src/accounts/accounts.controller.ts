import { BadRequestException, Body, Controller, Get, Headers, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IsArray, ArrayMaxSize, ArrayUnique, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { AccountsService } from './accounts.service';

class InviteDto {
  @IsString() @MinLength(3) @MaxLength(120) username!: string;
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) roleIds!: string[];
}

class PasswordResetIssueDto {
  @IsUUID() membershipId!: string;
}

class PasswordChangeDto {
  @IsString() @MinLength(1) @MaxLength(256) currentPassword!: string;
  @IsString() @MinLength(12) @MaxLength(256) newPassword!: string;
}

class AuditQueryDto {
  @IsOptional() @IsString() @MaxLength(120) action?: string;
  @IsOptional() @IsUUID() actorUserId?: string;
  @IsOptional() @IsUUID() targetUserId?: string;
  @IsOptional() @IsString() @MaxLength(64) from?: string;
  @IsOptional() @IsString() @MaxLength(64) to?: string;
  @IsOptional() @IsString() @MaxLength(160) search?: string;
  @IsOptional() @IsString() @MaxLength(8) limit?: string;
  @IsOptional() @IsString() @MaxLength(8) offset?: string;
}

@ApiTags('Accounts & Audit')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('accounts')
@UseGuards(AuthGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService, private readonly auth: AuthService) {}

  @Post('invitations')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Invite a new user account and generate a one-time activation token' })
  invite(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: InviteDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.accounts.invite(req.auth as AuthenticatedSession, body.username, body.roleIds);
  }

  @Post('password-resets')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Issue a one-time password reset token for a company membership' })
  issuePasswordReset(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: PasswordResetIssueDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.accounts.issuePasswordReset(req.auth as AuthenticatedSession, body.membershipId);
  }

  @Post('me/password')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Change the signed-in user password and revoke existing sessions' })
  async changePassword(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: PasswordChangeDto, @Res({ passthrough: true }) res: any) {
    this.auth.assertCsrfRequest(req, csrf);
    const result = await this.accounts.changePassword(req.auth as AuthenticatedSession, body.currentPassword, body.newPassword);
    res.clearCookie(this.auth.cookieNames().session, this.auth.clearSessionCookieOptions());
    return result;
  }

  @Get('audit-events')
  @ApiOperation({ summary: 'List and filter company-scoped audit events' })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'offset', required: false })
  auditEvents(@Req() req: any, @Query() query: AuditQueryDto) {
    return this.accounts.queryAuditEvents(req.auth as AuthenticatedSession, {
      action: query.action,
      actorUserId: query.actorUserId,
      targetUserId: query.targetUserId,
      from: query.from,
      to: query.to,
      search: query.search,
      limit: query.limit ? Number(query.limit) : undefined,
      offset: query.offset ? Number(query.offset) : undefined,
    });
  }

  @Get('audit-events/verify')
  @ApiOperation({ summary: 'Verify cryptographic hash-chain integrity across company-scoped audit events' })
  verifyAuditChain(@Req() req: any) {
    return this.accounts.verifyAuditChain(req.auth as AuthenticatedSession);
  }

  @Get('audit-events/export')
  @ApiOperation({ summary: 'Export filtered company-scoped audit events as CSV or JSON' })
  @ApiQuery({ name: 'format', required: false, enum: ['csv', 'json'] })
  async exportAuditEvents(@Req() req: any, @Query() query: AuditQueryDto & { format?: string }, @Res() res: any) {
    const format = (query.format ?? 'csv').toLowerCase();
    if (format !== 'csv' && format !== 'json') throw new BadRequestException('Export format must be csv or json.');
    const exported = await this.accounts.exportAuditEvents(req.auth as AuthenticatedSession, format, {
      action: query.action,
      actorUserId: query.actorUserId,
      targetUserId: query.targetUserId,
      from: query.from,
      to: query.to,
      search: query.search,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(exported.body);
  }
}
