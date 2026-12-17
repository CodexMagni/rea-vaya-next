import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, type AuthUser } from './auth.decorators.js';
import { EmailDto, LoginDto, RefreshDto, RegisterDto, ResendOtpDto, ResetPasswordDto, VerifyOtpDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
type Req = { ip?: string; body?: { email?: unknown } };
const byIpAndEmail = (req: Record<string, unknown>) => {
  const r = req as Req;
  return `${r.ip}:${String(r.body?.email ?? '').trim().toLowerCase()}`;
};
const byEmail = (req: Record<string, unknown>) => String((req as Req).body?.email ?? '').trim().toLowerCase();

// Limits from docs/SECURITY.md, "Rate limits".
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE, getTracker: byIpAndEmail } })
  verify(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyEmail(dto.email, dto.code, dto.deviceName);
  }

  @Public()
  @Post('resend-otp')
  @HttpCode(202)
  @Throttle({ default: { limit: 1, ttl: MINUTE, getTracker: byEmail } })
  resend(@Body() dto: ResendOtpDto) {
    return this.auth.resendOtp(dto.email, dto.purpose);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: MINUTE, getTracker: byIpAndEmail } })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password, dto.deviceName);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  forgot(@Body() dto: EmailDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE, getTracker: byIpAndEmail } })
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.email, dto.code, dto.newPassword);
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser) {
    await this.auth.logout(user.sessionId);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentUser() user: AuthUser) {
    await this.auth.logoutAll(user.id);
  }
}
