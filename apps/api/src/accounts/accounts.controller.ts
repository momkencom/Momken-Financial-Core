import { Body, Controller, Get, Headers, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsArray, ArrayMaxSize, ArrayUnique, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { AccountsService } from './accounts.service';
class InviteDto { @IsString() @MinLength(3) @MaxLength(120) username!: string; @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all',{each:true}) roleIds!: string[]; }
class PasswordResetIssueDto { @IsUUID() membershipId!: string; }
class PasswordChangeDto { @IsString() @MinLength(1) @MaxLength(256) currentPassword!: string; @IsString() @MinLength(12) @MaxLength(256) newPassword!: string; }
function csrfCookie(header: string | undefined, name: string): string | undefined { return header?.split(';').map((part)=>part.trim()).find((part)=>part.startsWith(`${name}=`))?.slice(name.length+1); }
@Controller('accounts')
@UseGuards(AuthGuard)
export class AccountsController {
 constructor(@Inject(AccountsService) private readonly accounts: AccountsService, @Inject(AuthService) private readonly auth: AuthService) {}
 private assertCsrf(req:any, header:string) { this.auth.assertCsrf(csrfCookie(req.headers.cookie,this.auth.cookieNames().csrf),header); }
 @Post('invitations') invite(@Req() req:any,@Headers('x-mfc-csrf') csrf:string,@Body() body:InviteDto) { this.assertCsrf(req,csrf);return this.accounts.invite(req.auth as AuthenticatedSession,body.username,body.roleIds); }
 @Post('password-resets') issuePasswordReset(@Req() req:any,@Headers('x-mfc-csrf') csrf:string,@Body() body:PasswordResetIssueDto) { this.assertCsrf(req,csrf);return this.accounts.issuePasswordReset(req.auth as AuthenticatedSession,body.membershipId); }
 @Post('me/password') async changePassword(@Req() req:any,@Headers('x-mfc-csrf') csrf:string,@Body() body:PasswordChangeDto,@Res({passthrough:true}) res:any) { this.assertCsrf(req,csrf);const result=await this.accounts.changePassword(req.auth as AuthenticatedSession,body.currentPassword,body.newPassword);res.clearCookie(this.auth.cookieNames().session,this.auth.clearSessionCookieOptions());return result; }
 @Get('audit-events') auditEvents(@Req() req:any) { return this.accounts.listAuditEvents(req.auth as AuthenticatedSession); }
}
