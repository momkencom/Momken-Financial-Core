import { Body, Controller, Delete, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { RbacService } from './rbac.service';

class RoleNameDto { @IsString() @MinLength(1) @MaxLength(120) name!: string; }
class RolePermissionsDto {
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) permissionCodes!: string[];
  @ApiPropertyOptional({ description: 'Current user password, required when changing sensitive permissions or editing a role assigned to active members.' })
  @IsOptional() @IsString() @MaxLength(256) currentPassword?: string;
}
class MembershipRolesDto { @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) roleIds!: string[]; }
class MembershipBranchScopeDto {
  @IsIn(['ALL', 'RESTRICTED']) branchScopeMode!: 'ALL' | 'RESTRICTED';
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) branchIds!: string[];
}
class UserStatusDto { @IsBoolean() isActive!: boolean; }
class MfaPolicyDto { @IsBoolean() required!: boolean; }

@ApiTags('RBAC & MFA Policy')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('rbac')
@UseGuards(AuthGuard)
export class RbacController {
  constructor(private readonly rbac: RbacService, private readonly auth: AuthService) {}

  @Get('security/mfa/policy')
  @ApiOperation({ summary: 'Get company and role MFA enforcement policies' })
  getMfaPolicy(@Req() req: any) { return this.rbac.getMfaPolicy(req.auth as AuthenticatedSession); }

  @Patch('security/mfa/company-policy')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Toggle mandatory MFA for the active company' })
  setCompanyMfaPolicy(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: MfaPolicyDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.setCompanyMfaRequired(req.auth as AuthenticatedSession, body.required);
  }

  @Patch('security/mfa/roles/:roleId')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Toggle mandatory MFA for a specific role' })
  setRoleMfaPolicy(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('roleId', new ParseUUIDPipe()) roleId: string, @Body() body: MfaPolicyDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.setRoleMfaRequired(req.auth as AuthenticatedSession, roleId, body.required);
  }

  @Get('roles')
  @ApiOperation({ summary: 'List company-scoped roles with permissions and member counts' })
  listRoles(@Req() req: any) { return this.rbac.listRoles(req.auth as AuthenticatedSession); }

  @Post('roles')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a custom company-scoped role' })
  createRole(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Body() body: RoleNameDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.createRole(req.auth as AuthenticatedSession, body.name);
  }

  @Patch('roles/:roleId')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Rename a custom role' })
  updateRole(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('roleId', new ParseUUIDPipe()) roleId: string, @Body() body: RoleNameDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.updateRole(req.auth as AuthenticatedSession, roleId, body.name);
  }

  @Delete('roles/:roleId')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Delete an unassigned custom role' })
  deleteRole(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('roleId', new ParseUUIDPipe()) roleId: string) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.deleteRole(req.auth as AuthenticatedSession, roleId);
  }

  @Put('roles/:roleId/permissions')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Replace permissions granted to a custom role (requires password re-verification for sensitive changes)' })
  replaceRolePermissions(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('roleId', new ParseUUIDPipe()) roleId: string, @Body() body: RolePermissionsDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.replaceRolePermissions(req.auth as AuthenticatedSession, roleId, body.permissionCodes, body.currentPassword);
  }

  @Get('permissions')
  @ApiOperation({ summary: 'List registered permission catalog' })
  listPermissions(@Req() req: any) { return this.rbac.listPermissions(req.auth as AuthenticatedSession); }

  @Get('users')
  @ApiOperation({ summary: 'List company memberships with user details, MFA status, and role assignments' })
  listUsers(@Req() req: any) { return this.rbac.listUsers(req.auth as AuthenticatedSession); }

  @Patch('memberships/:membershipId/status')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Activate or deactivate a company membership' })
  setMembershipActive(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('membershipId', new ParseUUIDPipe()) membershipId: string, @Body() body: UserStatusDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.setMembershipActive(req.auth as AuthenticatedSession, membershipId, body.isActive);
  }

  @Put('memberships/:membershipId/roles')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Replace roles assigned to a company membership' })
  setMembershipRoles(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('membershipId', new ParseUUIDPipe()) membershipId: string, @Body() body: MembershipRolesDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.setMembershipRoles(req.auth as AuthenticatedSession, membershipId, body.roleIds);
  }

  @Get('memberships/:membershipId/branches')
  @ApiOperation({ summary: 'Get branch-level ABAC scope assigned to a company membership' })
  getMembershipBranchScope(@Req() req: any, @Param('membershipId', new ParseUUIDPipe()) membershipId: string) {
    return this.rbac.getMembershipBranchScope(req.auth as AuthenticatedSession, membershipId);
  }

  @Put('memberships/:membershipId/branches')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Set branch-level ABAC scope (ALL or RESTRICTED) for a company membership' })
  setMembershipBranchScope(
    @Req() req: any,
    @Headers('x-mfc-csrf') csrf: string,
    @Param('membershipId', new ParseUUIDPipe()) membershipId: string,
    @Body() body: MembershipBranchScopeDto,
  ) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.rbac.setMembershipBranchScope(req.auth as AuthenticatedSession, membershipId, body.branchScopeMode, body.branchIds);
  }
}
