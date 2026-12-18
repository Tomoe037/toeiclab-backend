import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { LoginInput, RegisterInput } from './auth.dto';
import { AuthLimitGuard, SessionGuard } from './auth.guards';
import {
  AuthService,
  type AuthRequest,
  cookieName,
  lifetime,
} from './auth.service';
import type { AuthResponseDto } from './auth.contract';

const cookie: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
};

@Controller('api/auth')
@UseGuards(AuthLimitGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: false },
  }),
)
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register')
  @Header('Cache-Control', 'no-store')
  register(@Body() input: RegisterInput) {
    return this.auth.register(input);
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() input: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const { token, response } = await this.auth.login(input);
    res.cookie(cookieName, token, { ...cookie, maxAge: lifetime });
    return response;
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  me(@Req() req: AuthRequest): AuthResponseDto {
    return { user: req.account, csrfToken: req.csrfToken };
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(req);
    res.clearCookie(cookieName, cookie);
  }
}
