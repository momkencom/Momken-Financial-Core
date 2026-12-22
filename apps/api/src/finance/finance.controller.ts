import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { FinanceService } from './finance.service';

class UpdateFinanceSettingsDto {
  @IsOptional() @IsString() @Matches(/^[A-Za-z]{3}$/) baseCurrency?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(4) decimalPlaces?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) fiscalYearStartMonth?: number;
  @IsOptional() @IsBoolean() requireJournalApproval?: boolean;
}

class CreatePeriodDto {
  @Type(() => Number) @IsInt() @Min(1900) @Max(2200) fiscalYear!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(13) periodNumber!: number;
  @IsString() @MinLength(1) @MaxLength(20) code!: string;
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) endDate!: string;
}

class GenerateFiscalYearDto {
  @Type(() => Number) @IsInt() @Min(1900) @Max(2200) fiscalYear!: number;
}

class PeriodListQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2200) fiscalYear?: number;
  @IsOptional() @IsString() @MaxLength(16) status?: string;
}

@ApiTags('Finance & Periods')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('finance')
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly auth: AuthService,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: 'Get active company finance settings' })
  getSettings(@Req() req: any) {
    return this.finance.getSettings(req.auth as AuthenticatedSession);
  }

  @Put('settings')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update active company finance settings (base currency, decimal places, fiscal year start, approval workflow)' })
  updateSettings(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: UpdateFinanceSettingsDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.finance.updateSettings(req.auth as AuthenticatedSession, body);
  }

  @Get('periods')
  @ApiOperation({ summary: 'List accounting periods for the active company' })
  @ApiQuery({ name: 'fiscalYear', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'CLOSED', 'LOCKED'] })
  listPeriods(@Req() req: any, @Query() query: PeriodListQueryDto) {
    return this.finance.listPeriods(req.auth as AuthenticatedSession, query);
  }

  @Post('periods')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a custom accounting period in the active company' })
  createPeriod(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: CreatePeriodDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.finance.createPeriod(req.auth as AuthenticatedSession, body);
  }

  @Post('periods/generate')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Generate 12 monthly accounting periods for a fiscal year' })
  generateFiscalYear(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: GenerateFiscalYearDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.finance.generateFiscalYearPeriods(req.auth as AuthenticatedSession, body.fiscalYear);
  }

  @Post('periods/:id/close')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Close an OPEN accounting period' })
  closePeriod(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.finance.setPeriodStatus(req.auth as AuthenticatedSession, id, 'CLOSED');
  }

  @Post('periods/:id/reopen')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Reopen a CLOSED accounting period (LOCKED periods cannot be reopened)' })
  reopenPeriod(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.finance.setPeriodStatus(req.auth as AuthenticatedSession, id, 'OPEN');
  }

  @Post('periods/:id/lock')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Permanently lock an accounting period' })
  lockPeriod(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.finance.setPeriodStatus(req.auth as AuthenticatedSession, id, 'LOCKED');
  }
}
