import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { DesignerInput, ValidationJsonOutput } from '../../engine/engine.types';
import { FileInfo } from '../../integrations/filesystem/file-info';
import { Status } from '../surveys/survey.enums';

/** ≈ VersionDto — a design version's metadata (status is the survey's, lowercase). */
export interface VersionDto {
  surveyId: string;
  version: number;
  subVersion: number;
  valid: boolean;
  published: boolean;
  lastModified: string | null;
  /** The web version the design was saved with. */
  webVersion: number;
  status: Status;
}

/** ≈ DesignDto — the designer input plus the current version metadata. */
export interface DesignDto {
  designerInput: DesignerInput;
  versionDto: VersionDto;
}

/** ≈ PublishInfo — a published version marker the offline app holds. Also used
 *  as the offlineDesignDiff request body (validated by the global pipe); the
 *  service still checks `lastModified` is a wall-clock string. */
export class PublishInfo {
  @IsNumber() version: number;
  @IsNumber() subVersion: number;
  /** "yyyy-MM-dd HH:mm:ss" wall clock the client last synced. */
  @IsString() @IsNotEmpty() lastModified: string;
  /** In a response: the web version the published design was saved with. */
  @IsOptional() @IsInt() webVersion?: number;
}

/** The offlineDesignDiff request: the client's publish marker plus its own web version. */
export class OfflineDesignRequest extends PublishInfo {
  /** The web version bundled in the app; apps from before versioning send none (1). */
  @IsOptional() @IsInt() clientWebVersion?: number;
}

/**
 * ≈ DesignDiffDto — the offline-sync response: if the client is up to date it's
 * just the `publishInfo`; otherwise the new design + the resource files changed
 * since the client's `lastModified`, unless the client can't run it.
 */
export interface DesignDiffDto {
  files: FileInfo[];
  publishInfo: PublishInfo;
  /** False when the client's web version is too old for the published design;
   *  the design is then left out and the client keeps the one it has. */
  canRun: boolean;
  validationJsonOutput?: ValidationJsonOutput;
}

export interface SnapshotDto {
  id: string;
  savedAt: string;
  createdBy: { id: string; name: string | null } | null;
}

export interface SnapshotListDto {
  snapshots: SnapshotDto[];
}
