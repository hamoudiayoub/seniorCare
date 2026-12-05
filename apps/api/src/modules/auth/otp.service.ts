import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
  type OtpRequestResponse,
} from '@seniorcare/shared';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { Clock } from '../../common/clock';
import { hmac, numericCode, safeEqual } from '../../common/crypto';
import { AppError } from '../../common/errors';
import { ENV, type Env } from '../../config/env';
import { DB, type Database } from '../../database/database';
import { otpChallenges } from '../../database/schema';
import { SmsGateway } from './sms.gateway';

/** Max one-time codes per phone number in a sliding window. */
const MAX_REQUESTS_PER_WINDOW = 3;
const REQUEST_WINDOW_MS = 10 * 60_000;

@Injectable()
export class OtpService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly sms: SmsGateway,
    private readonly clock: Clock,
  ) {}

  async request(phone: string): Promise<OtpRequestResponse> {
    const now = this.clock.now();
    const [recent] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(otpChallenges)
      .where(
        and(eq(otpChallenges.phoneE164, phone), gt(otpChallenges.createdAt, new Date(now.getTime() - REQUEST_WINDOW_MS))),
      );
    if ((recent?.n ?? 0) >= MAX_REQUESTS_PER_WINDOW) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMITED, 'Too many codes requested, try again later');
    }

    const code = numericCode(OTP_LENGTH);
    await this.db.insert(otpChallenges).values({
      phoneE164: phone,
      codeHash: hmac(this.env.HASH_PEPPER, `${phone}:${code}`),
      expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
      createdAt: now,
    });
    await this.sms.send(phone, `SeniorCare : votre code est ${code}. Il expire dans 5 minutes. Ne le partagez avec personne.`);
    return { expiresInSeconds: OTP_TTL_SECONDS, ...(this.env.OTP_DEV_ECHO ? { devCode: code } : {}) };
  }

  /** Verifies and consumes the latest code for a phone number; throws a typed error otherwise. */
  async verify(phone: string, code: string): Promise<void> {
    const now = this.clock.now();
    const [challenge] = await this.db
      .select()
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phoneE164, phone), isNull(otpChallenges.consumedAt)))
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);

    if (!challenge || challenge.expiresAt <= now) throw AppError.unauthenticated(ERROR_CODES.OTP_EXPIRED, 'Code expired');
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw AppError.unauthenticated(ERROR_CODES.OTP_TOO_MANY_ATTEMPTS, 'Too many attempts');
    }

    if (!safeEqual(challenge.codeHash, hmac(this.env.HASH_PEPPER, `${phone}:${code}`))) {
      await this.db
        .update(otpChallenges)
        .set({ attempts: sql`${otpChallenges.attempts} + 1` })
        .where(eq(otpChallenges.id, challenge.id));
      throw new AppError(HttpStatus.UNAUTHORIZED, ERROR_CODES.OTP_INVALID, 'Invalid code', {
        remainingAttempts: Math.max(0, OTP_MAX_ATTEMPTS - challenge.attempts - 1),
      });
    }

    const consumed = await this.db
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(and(eq(otpChallenges.id, challenge.id), isNull(otpChallenges.consumedAt)))
      .returning({ id: otpChallenges.id });
    if (consumed.length === 0) throw AppError.unauthenticated(ERROR_CODES.OTP_EXPIRED, 'Code already used');
  }
}
