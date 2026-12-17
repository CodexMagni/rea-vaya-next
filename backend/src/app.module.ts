import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { CardsModule } from './cards/cards.controller.js';
import { PrismaModule } from './common/prisma.service.js';
import { validateEnv } from './config/env.js';
import { HealthController } from './health/health.controller.js';
import { NetworkModule } from './network/network.module.js';
import { HomeModule } from './notifications/home.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { JourneysModule } from './planner/journeys.module.js';
import { SimulatorModule } from './simulator/simulator.module.js';
import { TripsModule } from './trips/trips.module.js';
import { UsersModule } from './users/users.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // In memory: one API instance needs no Redis (docs/SECURITY.md, "Rate limits").
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
      // The payment tests send many requests on purpose.
      skipIf: () => process.env.NODE_ENV === 'test',
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    UsersModule,
    CardsModule,
    HomeModule,
    PaymentsModule,
    TripsModule,
    JourneysModule,
    SimulatorModule,
    NetworkModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: sign-in first, so rate limits can count per user.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
