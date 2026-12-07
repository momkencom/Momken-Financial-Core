import { Body, Controller, Delete, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { RbacService } from './rbac.service';

class RoleNameDto { @IsString() @MinLength(1) @MaxLength(120) name!: string; }
class RolePermissionsDto { @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) permissionCodes!: string[]; }
class MembershipRolesDto { @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) roleIds!: string[]; }
class UserStatusDto { @IsBoolean() isActive!: boolean; }
class MfaPolicyDto { @IsBoolean() required!: boolean; }

@Controller('rbac')
@UseGuards(AuthGuard)
export class RbacController {
  constructor(@Inject(RbacService) private readonly rbac: RbacService) {}
  @Get('security/mfa/policy') getMfaPolicy(@Req() req: any) { return this.rbac.getMfaPolicy(req.auth as AuthenticatedSession); }
  @Patch('security/mfa/company-policy') setCompanyMfaPolicy(@Req() req: any, @Body() body: MfaPolicyDto) { return this.rbac.setCompanyMfaRequired(req.auth as AuthenticatedSession, body.required); }
  @Patch('security/mfa/roles/:roleId') setRoleMfaPolicy(@Req() req: any, @Param('roleId', new ParseUUIDPipe()) roleId: string, @Body() body: MfaPolicyDto) { return this.rbac.setRoleMfaRequired(req.auth as AuthenticatedSession, roleId, body.required); }
  @Get('roles') listRoles(@Req() req: any) { return this.rbac.listRoles(req.auth as AuthenticatedSession); }
  @Post('roles') createRole(@Req() req: any, @Body() body: RoleNameDto) { return this.rbac.createRole(req.auth as AuthenticatedSession, body.name); }
  @Patch('roles/:roleId') updateRole(@Req() req: any, @Param('roleId', new ParseUUIDPipe()) roleId: string, @Body() body: RoleNameDto) { return this.rbac.updateRole(req.auth as AuthenticatedSession, roleId, body.name); }
  @Delete('roles/:roleId') deleteRole(@Req() req: any, @Param('roleId', new ParseUUIDPipe()) roleId: string) { return this.rbac.deleteRole(req.auth as AuthenticatedSession, roleId); }
  @Put('roles/:roleId/permissions') replaceRolePermissions(@Req() req: any, @Param('roleId', new ParseUUIDPipe()) roleId: string, @Body() body: RolePermissionsDto) { return this.rbac.replaceRolePermissions(req.auth as AuthenticatedSession, roleId, body.permissionCodes); }
  @Get('permissions') listPermissions(@Req() req: any) { return this.rbac.listPermissions(req.auth as AuthenticatedSession); }
  @Get('users') listUsers(@Req() req: any) { return this.rbac.listUsers(req.auth as AuthenticatedSession); }
  @Patch('memberships/:membershipId/status') setMembershipActive(@Req() req: any, @Param('membershipId', new ParseUUIDPipe()) membershipId: string, @Body() body: UserStatusDto) { return this.rbac.setMembershipActive(req.auth as AuthenticatedSession, membershipId, body.isActive); }
  @Put('memberships/:membershipId/roles') setMembershipRoles(@Req() req: any, @Param('membershipId', new ParseUUIDPipe()) membershipId: string, @Body() body: MembershipRolesDto) { return this.rbac.setMembershipRoles(req.auth as AuthenticatedSession, membershipId, body.roleIds); }
}
