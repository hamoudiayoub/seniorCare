import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  otpRequestSchema,
  otpVerifySchema,
  pairDeviceSchema,
  refreshRequestSchema,
  type AuthSession,
  type OtpRequestResponse,
  type RefreshRequest,
} from '@seniorcare/shared';
import type { z } from 'zod';
import { Public } from '../../common/auth';
import { zod } from '../../common/zod.pipe';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';

const STRICT = { default: { limit: 5, ttl: 60_000 } };

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
  ) {}

  @Post('otp/request')
  @HttpCode(202)
  @Throttle(STRICT)
  requestOtp(@Body(zod(otpRequestSchema)) body: z.output<typeof otpRequestSchema>): Promise<OtpRequestResponse> {
    return this.otp.request(body.phone);
  }

  @Post('otp/verify')
  @HttpCode(200)
  @Throttle(STRICT)
  verifyOtp(@Body(zod(otpVerifySchema)) body: z.output<typeof otpVerifySchema>): Promise<AuthSession> {
    return this.auth.verifyOtp(body);
  }

  @Post('pair')
  @HttpCode(200)
  @Throttle(STRICT)
  pair(@Body(zod(pairDeviceSchema)) body: z.output<typeof pairDeviceSchema>): Promise<AuthSession> {
    return this.auth.pair(body);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body(zod(refreshRequestSchema)) body: RefreshRequest) {
    const { userId: _userId, ...tokens } = await this.tokens.rotate(body.refreshToken);
    return tokens;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body(zod(refreshRequestSchema)) body: RefreshRequest): Promise<void> {
    await this.tokens.revoke(body.refreshToken);
  }
}
