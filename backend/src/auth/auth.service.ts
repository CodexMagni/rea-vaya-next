import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AppError } from '../common/app-error.js';
import type { Db } from '../common/prisma.js';
import { PrismaService } from '../common/prisma.service.js';
import { audit } from '../common/records.js';
import type { Env } from '../config/env.js';
import type { OtpPurpose, RoleName } from '../generated/prisma/client.js';
import {
  hashOtp,
  hashPassword,
  newOtp,
  newRefreshToken,
  normaliseEmail,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  sameHash,
  sessionIdOf,
  sha256,
  verifyPassword,
} from './secrets.js';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

/** The same answer whether or not the email exists. */
const CODE_SENT = { status: 'CODE_SENT' } as const;

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async register(input: { displayName: string; email: string; password: string }) {
    const email = normaliseEmail(input.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Don't reveal that the address is taken. An unconfirmed account just gets a new code.
      if (!existing.emailVerifiedAt) await this.issueOtp(existing.id, email, 'VERIFY_EMAIL');
      return CODE_SENT;
    }
    const commuter = await this.prisma.role.upsert({ where: { name: 'COMMUTER' }, update: {}, create: { name: 'COMMUTER' } });
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(input.password),
        profile: { create: { displayName: input.displayName.trim() } },
        roles: { create: { roleId: commuter.id } },
      },
    });
    await this.issueOtp(user.id, email, 'VERIFY_EMAIL');
    return CODE_SENT;
  }

  async resendOtp(rawEmail: string, purpose: OtpPurpose = 'VERIFY_EMAIL') {
    const email = normaliseEmail(rawEmail);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && (purpose === 'RESET_PASSWORD' || !user.emailVerifiedAt)) await this.issueOtp(user.id, email, purpose);
    return CODE_SENT;
  }

  async verifyEmail(rawEmail: string, code: string, deviceName?: string): Promise<Tokens> {
    const user = await this.prisma.user.findUnique({ where: { email: normaliseEmail(rawEmail) } });
    await this.consumeOtp(user?.id, code, 'VERIFY_EMAIL');
    const verified = await this.prisma.user.update({ where: { id: user!.id }, data: { emailVerifiedAt: new Date() } });
    return this.startSession(verified.id, deviceName);
  }

  async login(rawEmail: string, password: string, deviceName?: string): Promise<Tokens> {
    const user = await this.prisma.user.findUnique({ where: { email: normaliseEmail(rawEmail) } });
    // Always runs Argon2, so an unknown email answers as slowly as a wrong password.
    const ok = await verifyPassword(password, user?.passwordHash);
    if (!ok || !user || user.deletedAt) throw new AppError('WRONG_CREDENTIALS', 'Wrong email or password');
    if (!user.emailVerifiedAt) {
      await this.issueOtp(user.id, user.email, 'VERIFY_EMAIL');
      throw new AppError('EMAIL_NOT_CONFIRMED', 'Confirm your email first; a new code was sent');
    }
    await audit(this.prisma, { actorId: user.id, action: 'auth.sign_in', entity: 'user', entityId: user.id, metadata: { deviceName: deviceName ?? null } });
    return this.startSession(user.id, deviceName);
  }

  /** Rotates the refresh token. A token that was already used ends every session, because it may be stolen. */
  async refresh(token: string): Promise<Tokens> {
    const sessionId = sessionIdOf(token);
    const session = sessionId ? await this.prisma.session.findUnique({ where: { id: sessionId } }) : null;
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new AppError('SESSION_EXPIRED', 'Please sign in again');
    }
    if (!sameHash(sha256(token), session.refreshTokenHash)) {
      await this.prisma.session.updateMany({ where: { userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await audit(this.prisma, { actorId: session.userId, action: 'auth.refresh_reuse', entity: 'session', entityId: session.id });
      this.logger.warn(`Refresh token reused for session ${session.id}; all sessions ended`);
      throw new AppError('SESSION_EXPIRED', 'Please sign in again');
    }
    const next = newRefreshToken(session.id);
    // The condition on the old hash makes two simultaneous refreshes impossible to both win.
    const { count } = await this.prisma.session.updateMany({
      where: { id: session.id, refreshTokenHash: session.refreshTokenHash },
      data: { refreshTokenHash: next.hash, expiresAt: this.refreshExpiry() },
    });
    if (count !== 1) throw new AppError('SESSION_EXPIRED', 'Please sign in again');
    return this.tokens(session.userId, session.id, next.token);
  }

  async forgotPassword(rawEmail: string) {
    const email = normaliseEmail(rawEmail);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && !user.deletedAt) await this.issueOtp(user.id, email, 'RESET_PASSWORD');
    return CODE_SENT;
  }

  async resetPassword(rawEmail: string, code: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { email: normaliseEmail(rawEmail) } });
    await this.consumeOtp(user?.id, code, 'RESET_PASSWORD');
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user!.id },
        // Proving access to the inbox also confirms the email.
        data: { passwordHash: await hashPassword(newPassword), emailVerifiedAt: user!.emailVerifiedAt ?? new Date() },
      }),
      this.prisma.session.updateMany({ where: { userId: user!.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await audit(this.prisma, { actorId: user!.id, action: 'auth.password_reset', entity: 'user', entityId: user!.id });
    return { status: 'PASSWORD_CHANGED' as const };
  }

  async logout(sessionId: string) {
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async logoutAll(userId: string) {
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  // ---------------------------------------------------------------------------

  private refreshExpiry() {
    return new Date(Date.now() + this.config.get('REFRESH_TOKEN_DAYS', { infer: true }) * 24 * 60 * 60 * 1000);
  }

  private async startSession(userId: string, deviceName?: string): Promise<Tokens> {
    const session = await this.prisma.session.create({
      data: { userId, deviceName: deviceName ?? null, refreshTokenHash: sha256(`pending:${crypto.randomUUID()}`), expiresAt: this.refreshExpiry() },
    });
    const refresh = newRefreshToken(session.id);
    await this.prisma.session.update({ where: { id: session.id }, data: { refreshTokenHash: refresh.hash } });
    return this.tokens(userId, session.id, refresh.token);
  }

  private async tokens(userId: string, sessionId: string, refreshToken: string): Promise<Tokens> {
    const roles = await this.rolesOf(userId);
    const minutes = this.config.get('ACCESS_TOKEN_MINUTES', { infer: true });
    const accessToken = await this.jwt.signAsync({ sub: userId, sid: sessionId, roles }, { expiresIn: minutes * 60 });
    return { accessToken, refreshToken, expiresInSeconds: minutes * 60 };
  }

  private async rolesOf(userId: string): Promise<RoleName[]> {
    const rows = await this.prisma.userRole.findMany({ where: { userId }, include: { role: true } });
    return rows.map((r) => r.role.name);
  }

  private async issueOtp(userId: string, email: string, purpose: OtpPurpose) {
    const code = newOtp();
    const secret = this.config.get('JWT_ACCESS_SECRET', { infer: true });
    await this.prisma.$transaction([
      // Only the newest code works.
      this.prisma.otpCode.updateMany({ where: { userId, purpose, consumedAt: null }, data: { consumedAt: new Date() } }),
      this.prisma.otpCode.create({
        data: { userId, purpose, codeHash: hashOtp(code, userId, secret), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
      }),
    ]);
    // OTP_DELIVERY=console: the one thing SECURITY.md allows to be logged.
    this.logger.log(`[OTP_DELIVERY=console] ${purpose} code for ${email}: ${code} (valid 10 minutes)`);
  }

  private async consumeOtp(userId: string | undefined, code: string, purpose: OtpPurpose, db: Db = this.prisma) {
    const invalid = () => new AppError('CODE_INVALID', 'That code is wrong or has expired', { code: ['Wrong or expired code'] });
    if (!userId) throw invalid();
    const otp = await db.otpCode.findFirst({
      where: { userId, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { expiresAt: 'desc' },
    });
    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw invalid();
    const secret = this.config.get('JWT_ACCESS_SECRET', { infer: true });
    if (!sameHash(hashOtp(code, userId, secret), otp.codeHash)) {
      await db.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw invalid();
    }
    // Conditional update, so the same code can't be used twice at once.
    const { count } = await db.otpCode.updateMany({ where: { id: otp.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (count !== 1) throw invalid();
  }
}
