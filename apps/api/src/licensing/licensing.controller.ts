import { Body, Controller, Get, Headers, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { LicensingService } from './licensing.service';

class InstallLicenseDto {
  @IsString() @MinLength(2) @MaxLength(8192) payload!: string;
  @IsString() @MinLength(16) @MaxLength(512) signature!: string;
}

@ApiTags('Licensing')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('licensing')
@UseGuards(AuthGuard)
export class LicensingController {
  constructor(
    private readonly licensing: LicensingService,
    private readonly auth: AuthService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Evaluate active installation license entitlements, usage, and expiry state' })
  getStatus(@Req() req: any) {
    return this.licensing.getStatus(req.auth as AuthenticatedSession);
  }

  @Get('history')
  @ApiOperation({ summary: 'List installed license records for this installation' })
  getHistory(@Req() req: any) {
    return this.licensing.getHistory(req.auth as AuthenticatedSession);
  }

  @Put('license')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Verify and install an Ed25519-signed offline license entitlement envelope' })
  installLicense(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: InstallLicenseDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.licensing.installLicense(req.auth as AuthenticatedSession, body);
  }
}
