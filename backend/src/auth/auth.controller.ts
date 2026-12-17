import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from './current-user.decorator';
import { CurrentUserPrincipal } from './jwt.types';

@Controller('auth')
export class AuthController {
  /**
   * The caller's principal, decoded from their token by the global
   * JwtAuthGuard.
   */
  @Get('me')
  me(@CurrentUser() user: CurrentUserPrincipal) {
    return user;
  }
}
