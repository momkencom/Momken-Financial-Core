import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { ACCOUNT_TYPES, AccountType, LedgerService, NormalBalance } from './ledger.service';

class CreateAccountDto {
  @IsString() @MinLength(1) @MaxLength(40) code!: string;
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsIn(ACCOUNT_TYPES) accountType!: AccountType;
  @IsOptional() @IsIn(['DEBIT', 'CREDIT']) normalBalance?: NormalBalance;
  @IsOptional() @IsUUID() parentAccountId?: string | null;
  @IsOptional() @IsBoolean() allowPosting?: boolean;
  @IsOptional() @IsString() @MaxLength(400) description?: string | null;
}

class UpdateAccountDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(40) code?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsIn(ACCOUNT_TYPES) accountType?: AccountType;
  @IsOptional() @IsIn(['DEBIT', 'CREDIT']) normalBalance?: NormalBalance;
  @IsOptional() @IsUUID() parentAccountId?: string | null;
  @IsOptional() @IsBoolean() allowPosting?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MaxLength(400) description?: string | null;
}

class AccountListQueryDto {
  @IsOptional() @IsString() @MaxLength(20) accountType?: string;
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsIn(['true', 'false']) isActive?: string;
}

class JournalLineDto {
  @IsUUID() accountId!: string;
  @IsOptional() @IsUUID() legalEntityId?: string | null;
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional() @IsString() @MaxLength(300) description?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) debitMinor?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) creditMinor?: number;
}

class CreateJournalDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) entryDate!: string;
  @IsString() @MinLength(1) @MaxLength(400) description!: string;
  @IsOptional() @IsString() @MaxLength(120) reference?: string | null;
  @IsOptional() @IsString() @Matches(/^[A-Za-z]{3}$/) currencyCode?: string;
  @IsOptional() @IsUUID() legalEntityId?: string | null;
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string | null;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines!: JournalLineDto[];
}

class UpdateJournalDto {
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) entryDate?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(400) description?: string;
  @IsOptional() @IsString() @MaxLength(120) reference?: string | null;
  @IsOptional() @IsString() @Matches(/^[A-Za-z]{3}$/) currencyCode?: string;
  @IsOptional() @IsUUID() legalEntityId?: string | null;
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines?: JournalLineDto[];
}

class RejectJournalDto {
  @IsString() @MinLength(1) @MaxLength(400) reason!: string;
}

class ReverseJournalDto {
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) entryDate?: string;
  @IsOptional() @IsString() @MaxLength(120) reason?: string;
}

class JournalListQueryDto {
  @IsOptional() @IsString() @MaxLength(20) status?: string;
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) fromDate?: string;
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) toDate?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() legalEntityId?: string;
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

class ReportQueryDto {
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) fromDate?: string;
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) toDate?: string;
  @IsOptional() @IsUUID() periodId?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() legalEntityId?: string;
}

class BulkJournalActionDto {
  @IsIn(['submit', 'approve', 'post']) action!: 'submit' | 'approve' | 'post';
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  journalIds!: string[];
}

class MonthlyTrendsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() legalEntityId?: string;
}

@ApiTags('Ledger & Reports')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('ledger')
@UseGuards(AuthGuard)
export class LedgerController {
  constructor(
    private readonly ledger: LedgerService,
    private readonly auth: AuthService,
  ) {}

  // Chart of Accounts
  @Get('accounts')
  @ApiOperation({ summary: 'List Chart of Accounts entries in the active company' })
  @ApiQuery({ name: 'accountType', required: false, enum: ACCOUNT_TYPES })
  @ApiQuery({ name: 'isActive', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'search', required: false })
  listAccounts(@Req() req: any, @Query() query: AccountListQueryDto) {
    return this.ledger.listAccounts(req.auth as AuthenticatedSession, {
      accountType: query.accountType,
      search: query.search,
      isActive: query.isActive === undefined ? undefined : query.isActive === 'true',
    });
  }

  @Post('accounts/seed-starter')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Seed a starter Chart of Accounts for the active company (idempotent)' })
  seedStarterAccounts(@Req() req: any, @Headers('x-mfc-csrf') csrf: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.seedStarterAccounts(req.auth as AuthenticatedSession);
  }

  @Post('accounts')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a ledger account in the active company' })
  createAccount(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: CreateAccountDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.createAccount(req.auth as AuthenticatedSession, body);
  }

  @Patch('accounts/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update a ledger account in the active company' })
  updateAccount(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateAccountDto,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.updateAccount(req.auth as AuthenticatedSession, id, body);
  }

  @Delete('accounts/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Delete an unused ledger account in the active company' })
  deleteAccount(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.deleteAccount(req.auth as AuthenticatedSession, id);
  }

  // Journal Entries
  @Get('journals')
  @ApiOperation({ summary: 'List and filter journal entries in the active company' })
  listJournals(@Req() req: any, @Query() query: JournalListQueryDto) {
    return this.ledger.listJournals(req.auth as AuthenticatedSession, query);
  }

  @Post('journals/bulk-action')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Submit, approve, or post multiple journal entries independently' })
  bulkJournalAction(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: BulkJournalActionDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.bulkJournalAction(req.auth as AuthenticatedSession, body.action, body.journalIds);
  }

  @Get('journals/:id/audit-events')
  @ApiOperation({ summary: 'List audit trail events recorded for a single journal entry' })
  getJournalAuditEvents(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.ledger.getJournalAuditEvents(req.auth as AuthenticatedSession, id);
  }

  @Get('journals/:id')
  @ApiOperation({ summary: 'Get a single journal entry with all ordered lines' })
  getJournal(@Req() req: any, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.ledger.getJournal(req.auth as AuthenticatedSession, id);
  }

  @Post('journals')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a balanced double-entry journal draft (supports idempotencyKey)' })
  createJournal(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: CreateJournalDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.createJournal(req.auth as AuthenticatedSession, body);
  }

  @Patch('journals/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update a DRAFT journal entry and replace its lines' })
  updateJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateJournalDto,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.updateJournal(req.auth as AuthenticatedSession, id, body);
  }

  @Delete('journals/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Delete a DRAFT journal entry' })
  deleteJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.deleteJournal(req.auth as AuthenticatedSession, id);
  }

  @Post('journals/:id/submit')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Submit a DRAFT journal entry for approval' })
  submitJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.submitJournal(req.auth as AuthenticatedSession, id);
  }

  @Post('journals/:id/approve')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Approve a SUBMITTED journal entry (enforces creator/submitter Segregation of Duties)' })
  approveJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.approveJournal(req.auth as AuthenticatedSession, id);
  }

  @Post('journals/:id/reject')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Reject a SUBMITTED or APPROVED journal back to DRAFT with reason' })
  rejectJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: RejectJournalDto,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.rejectJournal(req.auth as AuthenticatedSession, id, body.reason);
  }

  @Post('journals/:id/post')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Post a journal entry into an OPEN accounting period and assign sequential journal number' })
  postJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.postJournal(req.auth as AuthenticatedSession, id);
  }

  @Post('journals/:id/reverse')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Reverse a POSTED journal entry by creating an offsetting posted reversal entry' })
  reverseJournal(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ReverseJournalDto,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.ledger.reverseJournal(req.auth as AuthenticatedSession, id, body);
  }

  // Financial Reports
  @Get('reports/trial-balance')
  @ApiOperation({ summary: 'Generate a company-scoped Trial Balance from posted journal entries' })
  trialBalance(@Req() req: any, @Query() query: ReportQueryDto) {
    return this.ledger.getTrialBalance(req.auth as AuthenticatedSession, query);
  }

  @Get('reports/account-ledger/:accountId')
  @ApiOperation({ summary: 'Generate an Account Ledger statement with running balances' })
  accountLedger(
    @Req() req: any,
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Query() query: ReportQueryDto,
  ) {
    return this.ledger.getAccountLedger(req.auth as AuthenticatedSession, accountId, query);
  }

  @Get('reports/financial-statements')
  @ApiOperation({ summary: 'Generate Income Statement (P&L) and Balance Sheet summaries from posted entries' })
  financialStatements(@Req() req: any, @Query() query: ReportQueryDto) {
    return this.ledger.getFinancialStatements(req.auth as AuthenticatedSession, query);
  }

  @Get('reports/monthly-trends')
  @ApiOperation({ summary: 'Generate monthly revenue, expense, and net income trends for a fiscal year' })
  monthlyTrends(@Req() req: any, @Query() query: MonthlyTrendsQueryDto) {
    return this.ledger.getMonthlyTrends(req.auth as AuthenticatedSession, query);
  }
}
