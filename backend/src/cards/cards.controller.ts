import { Body, Controller, Get, HttpCode, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import { IdPipe } from '../common/id.pipe.js';
import { clampLimit } from '../common/records.js';
import { cardView, CardsService } from './cards.service.js';

class LinkCardDto {
  @ApiProperty({ example: 'DEMO-CARD-0002' }) @IsString() @MaxLength(40) reference: string;
}

class RenameCardDto {
  @ApiProperty({ nullable: true, example: 'Work card' })
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @Length(0, 30)
  nickname: string | null;
}

const uuid = new IdPipe();

@ApiTags('Cards and accounts')
@ApiBearerAuth()
@Controller()
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Get('cards')
  async list(@CurrentUser() user: AuthUser) {
    return { items: await this.cards.list(user.id) };
  }

  @Post('cards/link')
  link(@CurrentUser() user: AuthUser, @Body() dto: LinkCardDto) {
    return this.cards.link(user.id, dto.reference);
  }

  @Get('cards/:id')
  async one(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return cardView(await this.cards.own(user.id, id));
  }

  @Patch('cards/:id')
  rename(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Body() dto: RenameCardDto) {
    return this.cards.rename(user.id, id, dto.nickname);
  }

  @Post('cards/:id/report-lost')
  @HttpCode(200)
  reportLost(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.cards.reportLost(user.id, id);
  }

  @Get('cards/:id/operations')
  operations(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Query('limit') limit?: string) {
    return this.cards.operations(user.id, id, clampLimit(limit));
  }

  @Get('accounts')
  async accounts(@CurrentUser() user: AuthUser) {
    return { items: await this.cards.accounts(user.id) };
  }

  @Post('accounts/:id/refresh')
  @HttpCode(200)
  refresh(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.cards.refreshAccount(user.id, id);
  }
}

@Module({ controllers: [CardsController], providers: [CardsService], exports: [CardsService] })
export class CardsModule {}
