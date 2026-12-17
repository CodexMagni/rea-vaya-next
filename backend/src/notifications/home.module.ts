import { Body, Controller, Get, HttpCode, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { CurrentUser, Public, type AuthUser } from '../auth/auth.decorators.js';
import { money } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { clampLimit, page, pageArgs } from '../common/records.js';
import { cardView } from '../cards/cards.service.js';
import { MIN_BALANCE_TO_TRAVEL_CENTS } from '../fares/fares.js';
import { tripView } from '../trips/trips.service.js';

// Home, notifications, service alerts and Contact us.

class TicketDto {
  @ApiProperty() @IsString() @Length(3, 100) subject: string;
  @ApiProperty() @IsString() @Length(10, 2000) body: string;
}

const currentAlerts = (prisma: PrismaService) => {
  const now = new Date();
  return prisma.serviceAlert.findMany({
    where: { startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    orderBy: { startsAt: 'desc' },
  });
};

const alertView = (a: { id: string; routeCodes: string[]; title: string; body: string; startsAt: Date; endsAt: Date | null }) => ({
  id: a.id,
  routes: a.routeCodes,
  title: a.title,
  body: a.body,
  startsAt: a.startsAt.toISOString(),
  endsAt: a.endsAt?.toISOString() ?? null,
});

@ApiTags('Home')
@ApiBearerAuth()
@Controller()
export class HomeController {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything Home needs in one request: quick when the free API is waking up, and one thing to save offline. */
  @Get('dashboard')
  async dashboard(@CurrentUser() user: AuthUser) {
    const [profile, cards, latest, unreadCount, alerts, pending] = await Promise.all([
      this.prisma.userProfile.findUnique({ where: { userId: user.id } }),
      this.prisma.transportCard.findMany({ where: { userId: user.id }, include: { account: true }, orderBy: { linkedAt: 'asc' } }),
      this.prisma.trip.findFirst({
        where: { account: { userId: user.id } },
        include: { origin: true, destination: true, card: { select: { id: true, last4: true, nickname: true } } },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      currentAlerts(this.prisma),
      this.prisma.topup.findMany({
        where: { userId: user.id, status: { in: ['AWAITING_PAYMENT', 'PAID_CREDIT_PENDING'] }, expiresAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
        select: { id: true, status: true },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);
    return {
      displayName: profile?.displayName ?? '',
      cards: cards.map(cardView),
      latestTrip: latest ? tripView(latest) : null,
      unreadCount,
      alert: alerts[0] ? alertView(alerts[0]) : null,
      pendingTopups: pending,
      minimumToTravel: money(MIN_BALANCE_TO_TRAVEL_CENTS),
      generatedAt: new Date().toISOString(),
      simulated: true,
    };
  }

  @Get('notifications')
  async notifications(@CurrentUser() user: AuthUser, @Query('limit') limit?: string, @Query('cursor') cursor?: string) {
    const take = clampLimit(limit);
    const rows = await this.prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...pageArgs(take, cursor && /^[0-9a-f-]{36}$/i.test(cursor) ? cursor : undefined),
    });
    const p = page(rows, take);
    return {
      items: p.items.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })),
      nextCursor: p.nextCursor,
      unreadCount: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    };
  }

  @Post('notifications/read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  }

  @Public()
  @Get('service-alerts')
  async alerts() {
    return { items: (await currentAlerts(this.prisma)).map(alertView) };
  }

  @Post('support-tickets')
  async ticket(@CurrentUser() user: AuthUser, @Body() dto: TicketDto) {
    const t = await this.prisma.supportTicket.create({ data: { userId: user.id, subject: dto.subject.trim(), body: dto.body.trim() } });
    return { id: t.id, status: t.status, createdAt: t.createdAt.toISOString() };
  }
}

@Module({ controllers: [HomeController] })
export class HomeModule {}
