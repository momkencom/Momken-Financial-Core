import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedSession, AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { BusinessPartnersService, PartnerKind } from './business-partners.service';

class CreatePartnerDto {
  @IsString() @MinLength(1) @MaxLength(40) code!: string;
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(80) taxNumber?: string;
  @IsOptional() @IsString() @MaxLength(500) address?: string;
}
class UpdatePartnerDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(40) code?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(80) taxNumber?: string;
  @IsOptional() @IsString() @MaxLength(500) address?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@ApiTags('Business Partners')
@ApiCookieAuth('__Host-MFC.Auth')
@Controller('business-partners')
@UseGuards(AuthGuard)
export class BusinessPartnersController {
  constructor(private readonly partners: BusinessPartnersService, private readonly auth: AuthService) {}

  @Get(':kind')
  @ApiOperation({ summary: 'List customers or vendors in the active company' })
  list(@Req() req: any, @Param('kind') kind: PartnerKind) {
    return this.partners.list(req.auth as AuthenticatedSession, this.assertKind(kind));
  }

  @Post(':kind')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Create a customer or vendor in the active company' })
  create(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('kind') kind: PartnerKind, @Body() body: CreatePartnerDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.partners.create(req.auth as AuthenticatedSession, this.assertKind(kind), body);
  }

  @Patch(':kind/:id')
  @ApiHeader({ name: 'x-mfc-csrf', required: true })
  @ApiOperation({ summary: 'Update a customer or vendor in the active company' })
  update(@Req() req: any, @Headers('x-mfc-csrf') csrf: string, @Param('kind') kind: PartnerKind, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdatePartnerDto) {
    this.auth.assertCsrfRequest(req, csrf);
    return this.partners.update(req.auth as AuthenticatedSession, this.assertKind(kind), id, body);
  }

  private assertKind(kind: string): PartnerKind {
    if (kind !== 'customer' && kind !== 'vendor') {
      const { BadRequestException } = require('@nestjs/common');
      throw new BadRequestException('Kind must be customer or vendor.');
    }
    return kind;
  }
}
