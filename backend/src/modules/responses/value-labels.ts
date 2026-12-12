import { ResponseField } from "../../engine/engine.types";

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
