import { Module } from '@nestjs/common';
import { CalculationsModule } from '../calculations/calculations.module';
import { DesignModule } from '../design/design.module';
import { ApiKeyGuard } from './api-key.guard';
import {
  ApiKeysController,
  PublicApiController,
  SurveyWebhooksController,
} from './live-tables.controller';
import { LiveTablesService } from './live-tables.service';

@Module({
  imports: [DesignModule, CalculationsModule],
  controllers: [ApiKeysController, PublicApiController, SurveyWebhooksController],
  providers: [LiveTablesService, ApiKeyGuard],
  exports: [LiveTablesService],
})
export class LiveTablesModule {}
