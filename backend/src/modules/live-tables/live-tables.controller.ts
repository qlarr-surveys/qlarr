import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  isISO8601,
  Length,
} from 'class-validator';
import { CurrentUser } from '../../auth/current-user.decorator';
import { CurrentUserPrincipal } from '../../auth/jwt.types';
import { Public } from '../../auth/public.decorator';
import { Role } from '../../auth/role.enum';
import { Roles } from '../../auth/roles.decorator';
import { ApiKeyGuard, ApiKeyThrottlerGuard, CurrentApiKey } from './api-key.guard';
import { ApiKey, LiveEvent, LiveTablesService } from './live-tables.service';

class CreateApiKeyDto {
  @IsString()
  @Length(1, 100)
  name!: string;

  /** Omitted or empty: every survey. */
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  surveyIds?: string[];
}

class SubscribeDto {
  @IsUrl({ require_tld: false })
  url!: string;

  @ArrayNotEmpty()
  @IsIn(['response.submitted', 'response.deleted'], { each: true })
  events!: LiveEvent[];
}

/**
 * `since` as a UTC ISO string. Any ISO 8601 offset is applied; a time without
 * one is taken as UTC (as a date alone already is), not as server-local time.
 */
function parseSince(since?: string): string | undefined {
  if (since == null) return undefined;
  const utc = /T[^Z+-]*$/.test(since) ? `${since}Z` : since;
  const date = new Date(utc);
  if (!isISO8601(since, { strict: true }) || Number.isNaN(date.getTime())) {
    throw new BadRequestException('since must be an ISO 8601 date');
  }
  return date.toISOString();
}

/** API key management for super admins (JWT auth). */
@Controller('api-keys')
@Roles(Role.SUPER_ADMIN)
export class ApiKeysController {
  constructor(private readonly live: LiveTablesService) {}

  /** The key is returned only here, once. */
  @Post()
  create(@Body() body: CreateApiKeyDto, @CurrentUser() user: CurrentUserPrincipal) {
    return this.live.createKey(body.name, body.surveyIds ?? null, user.userId);
  }

  /** Every survey, for picking a key's scope. */
  @Get('surveys')
  surveys() {
    return this.live.allSurveys();
  }

  @Get()
  list() {
    return this.live.listKeys();
  }

  @Delete(':id')
  @HttpCode(204)
  revoke(@Param('id', ParseUUIDPipe) id: string) {
    return this.live.revokeKey(id);
  }
}

/** A survey's webhooks, managed from its settings (JWT auth). */
@Controller('survey/:surveyId/webhooks')
@Roles(Role.SUPER_ADMIN, Role.SURVEY_ADMIN)
export class SurveyWebhooksController {
  constructor(private readonly live: LiveTablesService) {}

  @Get()
  list(@Param('surveyId', ParseUUIDPipe) surveyId: string) {
    return this.live.listWebhooks(surveyId);
  }

  /** The signing secret is returned only here, once. */
  @Post()
  add(
    @Param('surveyId', ParseUUIDPipe) surveyId: string,
    @Body() body: SubscribeDto,
  ) {
    return this.live.subscribe(null, surveyId, body.url, body.events);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('surveyId', ParseUUIDPipe) surveyId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.live.deleteWebhook(surveyId, id);
  }
}

/**
 * The public API (API key auth), for Zapier, Make, n8n, Databricks, scripts.
 * A key sees only its surveys, and is rate-limited on its own.
 */
@Controller('public-api/v1')
@Public()
@UseGuards(ApiKeyGuard, ApiKeyThrottlerGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class PublicApiController {
  constructor(private readonly live: LiveTablesService) {}

  /** Lets clients (Zapier's auth test) check a key. */
  @Get('me')
  me(@CurrentApiKey() key: ApiKey) {
    return { apiKeyId: key.id, surveyIds: key.surveyIds };
  }

  @Get('surveys')
  surveys(@CurrentApiKey() key: ApiKey) {
    return this.live.listSurveys(key);
  }

  /** Column labels: `[{code, label, type}]` for each answer field. */
  @Get('surveys/:surveyId/fields')
  fields(
    @Param('surveyId', ParseUUIDPipe) surveyId: string,
    @CurrentApiKey() key: ApiKey,
  ) {
    this.live.assertAllowed(key, surveyId);
    return this.live.fields(surveyId);
  }

  @Get('surveys/:surveyId/responses')
  responses(
    @Param('surveyId', ParseUUIDPipe) surveyId: string,
    @CurrentApiKey() key: ApiKey,
    @Query('since') since?: string,
    @Query('after', new ParseUUIDPipe({ optional: true })) after?: string,
    @Query('limit') limit?: string,
    @Query('latest') latest?: string,
  ) {
    this.live.assertAllowed(key, surveyId);
    return this.live.submittedResponses(
      surveyId,
      parseSince(since),
      after,
      Number(limit) || 100,
      latest === 'true',
    );
  }

  @Get('surveys/:surveyId/deleted')
  deleted(
    @Param('surveyId', ParseUUIDPipe) surveyId: string,
    @CurrentApiKey() key: ApiKey,
    @Query('since') since?: string,
  ) {
    this.live.assertAllowed(key, surveyId);
    return this.live.deletedResponses(surveyId, parseSince(since));
  }

  @Post('surveys/:surveyId/webhooks')
  subscribe(
    @Param('surveyId', ParseUUIDPipe) surveyId: string,
    @Body() body: SubscribeDto,
    @CurrentApiKey() key: ApiKey,
  ) {
    this.live.assertAllowed(key, surveyId);
    return this.live.subscribe(key.id, surveyId, body.url, body.events);
  }

  @Delete('webhooks/:id')
  @HttpCode(204)
  unsubscribe(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentApiKey() key: ApiKey,
  ) {
    return this.live.unsubscribe(key.id, id);
  }
}
