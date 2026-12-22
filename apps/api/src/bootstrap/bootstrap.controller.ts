import { Body, Controller, Get, Headers, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthService } from '../auth/auth.service';
import { BootstrapService } from './bootstrap.service';

class InitializeBootstrapDto {
  @IsString() @MinLength(1) @MaxLength(160) installationName!: string;
  @IsString() @MinLength(1) @MaxLength(40) companyCode!: string;
  @IsString() @MinLength(1) @MaxLength(200) companyName!: string;
  @IsString() @MinLength(1) @MaxLength(40) legalEntityCode!: string;
  @IsString() @MinLength(1) @MaxLength(200) legalEntityName!: string;
  @IsString() @MinLength(1) @MaxLength(40) branchCode!: string;
  @IsString() @MinLength(1) @MaxLength(200) branchName!: string;
  @IsString() @MinLength(3) @MaxLength(120) username!: string;
  @IsString() @MinLength(14) @MaxLength(256) password!: string;
  @IsOptional() @IsString() @MaxLength(256) bootstrapToken?: string;
}

@ApiTags('Bootstrap')
@Controller('bootstrap')
export class BootstrapController {
  constructor(private readonly bootstrap: BootstrapService, private readonly auth: AuthService) {}

  @Get('status')
  @ApiOperation({ summary: 'Check whether this installation has been initialized and retrieve public company selectors' })
  status() {
    return this.bootstrap.getStatus();
  }

  @Post('initialize')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Perform one-time guided installation initialization (permanently locked after first run)' })
  initialize(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: InitializeBootstrapDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.bootstrap.initializeFromWeb(body);
  }
}
