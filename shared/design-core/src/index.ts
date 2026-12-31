// @qlarr/design-core — Redux-agnostic survey design/mutation logic.
//
// Consumed by the frontend (as a createSlice delegate), the NestJS backend, and
// the cloud AI module. Everything here is pure: no React/MUI/DOM, no Redux/immer.

// All mutation functions + buildDesignState + mapCodeToUserFriendlyOrder.
export * from "./state/mutations";

// Repetition authoring: enable/disable/updateRepetitionSource + pure derivation.
export * from "./state/repetition";

// Pure helpers consumed by the frontend and AI directly.
export { instructionByCode, brokenQuotaCodes } from "./state/addInstructions";
export {
  replaceFormatInstructions,
  getAllFormatInstructions,
} from "./utils/formatInstructions";
export { isQuestion, isGroup, buildCodeIndex } from "./utils/pureUtils";
export { accessibleDependencies } from "./utils/dependencies";
export { jumpDestinations } from "./utils/jumpDestinations";
export { buildReferences } from "./utils/buildReferences";
export {
  OPERATORS,
  getOperatorsForFieldType,
  findOperatorByJsonLogicOp,
} from "./logic/operators";
export { jsonLogicToTree, treeToJsonLogic } from "./logic/jsonLogic";
export { buildLogicFields } from "./logic/buildFields";
export { getFieldType, hasOtherOption, isRankingType } from "./factory/fieldTypes";
export {
  isArrayType,
  setupOptions,
  CARRY_FORWARD_SOURCE_TYPES,
} from "./constants/design";
export { STRIP_TAGS_PATTERN } from "./constants/instruction";
export { DESIGN_SURVEY_MODE } from "./constants/designMode";
// Survey theme: defaults, font/size choices, and color/backdrop helpers (shared
// with the AI theme agent).
export * from "./constants/surveyTheme";
export * from "./utils/surveyTheme";
// The web version saved designs are stamped with: migrations + client checks.
export * from "./webVersion";
export {
  MAX_FILE_SIZE_BYTES,
  MAX_VIDEO_FILE_SIZE_BYTES,
} from "./constants/upload";
