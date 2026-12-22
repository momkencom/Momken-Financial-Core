import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AuthService } from './auth.service';
import { readCookie } from '../common/cookies';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<any>();
    const cookie = readCookie(request.headers.cookie, this.auth.cookieNames().session);
    request.auth = await this.auth.authenticate(cookie);
    return true;
  }
}
