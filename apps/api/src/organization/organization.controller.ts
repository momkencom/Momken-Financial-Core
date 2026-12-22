import { Body, Controller, Delete, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { OrganizationService } from './organization.service';

class CreateOrgUnitDto {
  @IsString() @MinLength(1) @MaxLength(40) code!: string;
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
}

class UpdateOrgUnitDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(40) code?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
}

class UpdateCompanyDto extends UpdateOrgUnitDto {
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@ApiTags('Organization')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('organization')
@UseGuards(AuthGuard)
export class OrganizationController {
  constructor(private readonly organization: OrganizationService, private readonly auth: AuthService) {}

  @Get('companies')
  @ApiOperation({ summary: 'List companies in the current installation' })
  listCompanies(@Req() req: any) { return this.organization.listCompanies(req.auth as AuthenticatedSession); }

  @Post('companies')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a company and attach the creator as its initial Administrator' })
  createCompany(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: CreateOrgUnitDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.createCompany(req.auth as AuthenticatedSession, body);
  }

  @Patch('companies/:companyId')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update a company code, name, or active status' })
  updateCompany(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('companyId', new ParseUUIDPipe()) companyId: string, @Body() body: UpdateCompanyDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.updateCompany(req.auth as AuthenticatedSession, companyId, body);
  }

  @Get('legal-entities')
  @ApiOperation({ summary: 'List legal entities in the active company' })
  listLegalEntities(@Req() req: any) { return this.organization.listLegalEntities(req.auth as AuthenticatedSession); }

  @Post('legal-entities')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a legal entity in the active company' })
  createLegalEntity(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: CreateOrgUnitDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.createLegalEntity(req.auth as AuthenticatedSession, body);
  }

  @Patch('legal-entities/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update a legal entity in the active company' })
  updateLegalEntity(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateOrgUnitDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.updateLegalEntity(req.auth as AuthenticatedSession, id, body);
  }

  @Delete('legal-entities/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Delete a legal entity from the active company' })
  deleteLegalEntity(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.deleteLegalEntity(req.auth as AuthenticatedSession, id);
  }

  @Get('branches')
  @ApiOperation({ summary: 'List branches in the active company' })
  listBranches(@Req() req: any) { return this.organization.listBranches(req.auth as AuthenticatedSession); }

  @Post('branches')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a branch in the active company' })
  createBranch(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: CreateOrgUnitDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.createBranch(req.auth as AuthenticatedSession, body);
  }

  @Patch('branches/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update a branch in the active company' })
  updateBranch(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateOrgUnitDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.updateBranch(req.auth as AuthenticatedSession, id, body);
  }

  @Delete('branches/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Delete a branch from the active company' })
  deleteBranch(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('id', new ParseUUIDPipe()) id: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.organization.deleteBranch(req.auth as AuthenticatedSession, id);
  }
}
