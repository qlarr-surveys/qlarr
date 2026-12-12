import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiKey, LiveTablesService } from './live-tables.service';

/**
 * Public API auth: `Authorization: Bearer qlarr_…` or `X-API-Key: qlarr_…`.
 * Routes using it are also @Public() so the global JWT guard lets them through.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly live: LiveTablesService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    const key =
      (header?.startsWith('Bearer ') ? header.slice(7) : undefined) ??
      req.headers['x-api-key'];
    const apiKey = key ? await this.live.authenticate(String(key)) : null;
    if (!apiKey) throw new UnauthorizedException('Invalid API key');
    req.apiKey = apiKey;
    return true;
  }
}

/**
 * Rate-limits per API key (runs after ApiKeyGuard), so one integration can't
 * starve the others, and the proxy's shared IP doesn't throttle everyone.
 */
@Injectable()
export class ApiKeyThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return `apikey:${req.apiKey.id}`;
  }
}

/** The authenticated API key. */
export const CurrentApiKey = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ApiKey =>
    ctx.switchToHttp().getRequest().apiKey,
);
