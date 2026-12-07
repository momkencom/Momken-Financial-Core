import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { AuthService } from './auth.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<any>();
    const cookieName = this.auth.cookieNames().session;
    const cookieHeader = request.headers.cookie as string | undefined;
    const cookie = cookieHeader?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
    request.auth = await this.auth.authenticate(cookie ? decodeURIComponent(cookie) : undefined);
    return true;
  }
}
