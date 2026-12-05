import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ERROR_CODES, type Role } from '@seniorcare/shared';
import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { AccessTokenClaims } from '../../common/auth';
import { Clock } from '../../common/clock';
import { hmac, randomToken, safeEqual } from '../../common/crypto';
import { AppError } from '../../common/errors';
import { ENV, type Env } from '../../config/env';
import { DB, type Database } from '../../database/database';
import { devices, refreshTokens, users } from '../../database/schema';

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
}

/**
 * Short-lived access JWT + rotating, device-bound refresh token (ADR-0005).
 * Refresh token format: `<tokenId>.<secret>`; only an HMAC of the secret is stored.
 * Presenting an already-rotated token is treated as theft: the whole family is revoked.
 */
@Injectable()
export class TokenService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly jwt: JwtService,
    private readonly clock: Clock,
  ) {}

  async issue(
    tx: Database,
    user: { id: string; role: Role },
    deviceId: string,
    familyId: string = randomUUID(),
  ): Promise<IssuedTokens & { tokenId: string }> {
    const now = this.clock.now();
    const claims: AccessTokenClaims = { sub: user.id, role: user.role, did: deviceId, typ: 'access' };
    // `iat` comes from the injectable clock so that expiry is deterministic under test.
    const accessToken = await this.jwt.signAsync(
      { ...claims, iat: Math.floor(now.getTime() / 1000) },
      { expiresIn: this.env.JWT_ACCESS_TTL_SECONDS },
    );
    const tokenId = randomUUID();
    const secret = randomToken(32);
    await tx.insert(refreshTokens).values({
      id: tokenId,
      userId: user.id,
      deviceId,
      familyId,
      tokenHash: hmac(this.env.HASH_PEPPER, secret),
      expiresAt: new Date(now.getTime() + this.env.REFRESH_TTL_DAYS * 86_400_000),
      createdAt: now,
    });
    return {
      tokenId,
      accessToken,
      accessTokenExpiresAt: new Date(now.getTime() + this.env.JWT_ACCESS_TTL_SECONDS * 1000).toISOString(),
      refreshToken: `${tokenId}.${secret}`,
    };
  }

  private parse(refreshToken: string): { id: string; secret: string } {
    const [id, secret] = refreshToken.split('.');
    if (!id || !secret || !/^[0-9a-f-]{36}$/i.test(id)) {
      throw AppError.unauthenticated(ERROR_CODES.REFRESH_TOKEN_INVALID);
    }
    return { id, secret };
  }

  async rotate(refreshToken: string): Promise<IssuedTokens & { userId: string }> {
    const { id, secret } = this.parse(refreshToken);
    const now = this.clock.now();

    const result = await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(refreshTokens).where(eq(refreshTokens.id, id)).for('update');
      if (!row || !safeEqual(row.tokenHash, hmac(this.env.HASH_PEPPER, secret))) {
        return { error: ERROR_CODES.REFRESH_TOKEN_INVALID } as const;
      }
      if (row.revokedAt) {
        if (row.replacedById) {
          await tx
            .update(refreshTokens)
            .set({ revokedAt: now })
            .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
          return { error: ERROR_CODES.REFRESH_TOKEN_REUSED } as const;
        }
        return { error: ERROR_CODES.REFRESH_TOKEN_INVALID } as const;
      }
      if (row.expiresAt <= now) return { error: ERROR_CODES.REFRESH_TOKEN_INVALID } as const;

      const [user] = await tx.select().from(users).where(eq(users.id, row.userId));
      const [device] = await tx.select().from(devices).where(eq(devices.id, row.deviceId));
      if (!user || user.deletedAt) return { error: ERROR_CODES.ACCOUNT_DELETED } as const;
      if (!device || device.revokedAt) return { error: ERROR_CODES.REFRESH_TOKEN_INVALID } as const;

      const issued = await this.issue(tx, user, device.id, row.familyId);
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now, replacedById: issued.tokenId })
        .where(eq(refreshTokens.id, row.id));
      await tx.update(devices).set({ lastSeenAt: now }).where(eq(devices.id, device.id));
      return { tokens: issued, userId: user.id } as const;
    });

    // Errors are thrown after commit so that a family revocation is persisted.
    if ('error' in result) throw AppError.unauthenticated(result.error);
    const { tokenId: _ignored, ...tokens } = result.tokens;
    return { ...tokens, userId: result.userId };
  }

  /** Logout: revokes the token family and unbinds the device's push token. */
  async revoke(refreshToken: string): Promise<void> {
    const { id, secret } = this.parse(refreshToken);
    const [row] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.id, id));
    if (!row || !safeEqual(row.tokenHash, hmac(this.env.HASH_PEPPER, secret))) return;
    const now = this.clock.now();
    await this.db.transaction(async (tx) => {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
      await tx.update(devices).set({ revokedAt: now, pushToken: null }).where(eq(devices.id, row.deviceId));
    });
  }

  async revokeAllForUser(tx: Database, userId: string): Promise<void> {
    const now = this.clock.now();
    await tx
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
    await tx.update(devices).set({ revokedAt: now, pushToken: null }).where(eq(devices.userId, userId));
  }
}
