import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesystemModule } from '../../integrations/filesystem/filesystem.module';
import { AutoCompleteRepository } from '../surveys/autocomplete.repository';
import { SurveyEntity } from '../surveys/survey.entity';
import { VersionEntity } from '../surveys/version.entity';
import { DesignSnapshotEntity } from './design-snapshot.entity';
import { DesignSnapshotService } from './design-snapshot.service';
import { DesignController } from './design.controller';
import { DesignService } from './design.service';
import { QuotaService } from './quota.service';
import { VersionRepository } from './version.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([SurveyEntity, VersionEntity, DesignSnapshotEntity]),
    FilesystemModule,
  ],
  controllers: [DesignController],
  providers: [
    DesignService,
    DesignSnapshotService,
    QuotaService,
    VersionRepository,
    AutoCompleteRepository,
  ],
  // VersionRepository and AutoCompleteRepository are exported so
  // SurveysModule (which imports DesignModule) shares the single home for
  // `versions` and `auto_complete` table access.
  exports: [DesignService, QuotaService, VersionRepository, AutoCompleteRepository],
})
export class DesignModule {}
