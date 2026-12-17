import { Body, Controller, Delete, Get, HttpCode, Module, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length, ValidateIf } from 'class-validator';
import { randomBytes, randomUUID } from 'node:crypto';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import { hashPassword } from '../auth/secrets.js';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../common/prisma.service.js';
import { audit } from '../common/records.js';

class UpdateMeDto {
  @ApiProperty({ required: false }) @ValidateIf((_, v) => v !== undefined) @IsString() @Length(1, 60) displayName?: string;
  @ApiProperty({ required: false, enum: ['dark', 'light', 'system'] })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['dark', 'light', 'system'])
  theme?: 'dark' | 'light' | 'system';
}

@ApiTags('Profile')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, include: { profile: true } });
    if (!u || u.deletedAt) throw new AppError('NOT_FOUND', 'Not found');
    return {
      id: u.id,
      email: u.email,
      displayName: u.profile?.displayName ?? '',
      theme: u.profile?.theme ?? 'dark',
      emailConfirmed: !!u.emailVerifiedAt,
      roles: user.roles,
    };
  }

  @Patch('me')
  async update(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    await this.prisma.userProfile.upsert({
      where: { userId: user.id },
      update: { displayName: dto.displayName?.trim(), theme: dto.theme },
      create: { userId: user.id, displayName: dto.displayName?.trim() ?? '', theme: dto.theme ?? 'dark' },
    });
    return this.me(user);
  }

  /**
   * Deletes personal data (docs/SECURITY.md, "Privacy"). The ledger and trips stay
   * complete, but the account no longer points to a person.
   */
  @Delete('me')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser) {
    await this.prisma.$transaction(async (tx) => {
      await tx.userProfile.deleteMany({ where: { userId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.otpCode.deleteMany({ where: { userId: user.id } });
      await tx.paymentMethod.deleteMany({ where: { userId: user.id } });
      await tx.favouriteRoute.deleteMany({ where: { userId: user.id } });
      await tx.notification.deleteMany({ where: { userId: user.id } });
      await tx.autoReloadRule.deleteMany({ where: { userId: user.id } });
      await tx.supportTicket.updateMany({ where: { userId: user.id }, data: { body: '[deleted]', subject: '[deleted]' } });
      await tx.transportCard.updateMany({ where: { userId: user.id }, data: { status: 'BLOCKED', nickname: null } });
      await tx.user.update({
        where: { id: user.id },
        data: {
          email: `deleted-${randomUUID()}@invalid.example`,
          phone: null,
          passwordHash: await hashPassword(randomBytes(32).toString('hex')),
          deletedAt: new Date(),
        },
      });
      await audit(tx, { actorId: user.id, action: 'user.deleted', entity: 'user', entityId: user.id });
    });
  }
}

@Module({ controllers: [UsersController] })
export class UsersModule {}
