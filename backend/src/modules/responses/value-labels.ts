import { stripTags } from "../../common/strip-tags";
import { EngineService } from "../../engine/engine.service";
import { ComponentIndex, ResponseField } from "../../engine/engine.types";

/** Resolving stored answer values to their labels (export and public API). */

export function resolveListAndEnumValues(
  raw: unknown,
  questionCode: string,
  dataType: unknown,
  labels: Record<string, string>,
): unknown {
  const toLabel = (code: unknown) => labels[questionCode + String(code)] ?? code;
  const type = dataTypeName(dataType);
  // An unanswered enum stores an empty string; resolving it would land on
  // `labels[questionCode]` (the question's own label) instead of an answer, so
  // leave it empty for the caller's empty-value filter to drop.
  if (type === "enum" && typeof raw === "string" && raw !== "")
    return toLabel(raw);
  if (type === "list" && Array.isArray(raw)) return raw.map(toLabel).join(", ");
  return raw;
}

/**
 * componentCode → `dataType` for every `VALUE` field in the response schema, so
 * cells/response values can resolve choice answer codes to their labels.
 */
export function valueDataTypes(
  schema: ResponseField[],
): Record<string, unknown> {
  const byCode: Record<string, unknown> = {};
  for (const f of schema) {
    if (String(f.columnName) === "VALUE") byCode[f.componentCode] = f.dataType;
  }
  return byCode;
}

/**
 * Schema `dataType` is either a bare string (`"string"`, `"double"`, …) or an
 * object with a `type` discriminator (`{type:"enum",…}` / `{type:"list",…}`).
 * Normalize both to the lowercase type name.
 */
export function dataTypeName(dataType: unknown): string | undefined {
  if (typeof dataType === "string") return dataType.toLowerCase();
  if (
    dataType &&
    typeof dataType === "object" &&
    typeof (dataType as { type?: unknown }).type === "string"
  ) {
    return (dataType as { type: string }).type.toLowerCase();
  }
  return undefined;
}

/** Component code → plain-text label for the survey's default language. */
export function resolveLabels(
  engine: EngineService,
  survey: Record<string, unknown>,
): Record<string, string> {
  const lang =
    (survey.defaultLang as { code?: string } | undefined)?.code ?? "en";
  const labels: Record<string, string> = {};
  for (const [code, value] of Object.entries(engine.labels(survey, lang))) {
    if (value !== "") labels[code] = stripTags(value); // non-empty, then strip HTML
  }
  return labels;
}

/** `resolveLabels`, then collapse `{{ pipe refs }}` to a literal `{{...}}`. */
export function exportLabels(
  engine: EngineService,
  survey: Record<string, unknown>,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const [code, value] of Object.entries(resolveLabels(engine, survey))) {
    labels[code] = value.replace(/\{\{.*?\}\}/g, "{{...}}");
  }
  return labels;
}

/**
 * The schema's `.value` fields, ordered by the component's position in the
 * design's component index. Driving this from the schema rather than the
 * responses in range keeps the column set stable and complete across export
 * chunks.
 */
export function valueFieldsInDesignOrder(
  schema: ResponseField[],
  componentIndexList: ComponentIndex[],
): ResponseField[] {
  const order = new Map(componentIndexList.map((c, i) => [c.code, i]));
  const pos = (code: string) => order.get(code) ?? -1;
  return schema
    .filter((f) => String(f.columnName) === "VALUE")
    .sort((a, b) => pos(a.componentCode) - pos(b.componentCode));
}
