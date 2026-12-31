import { EngineService } from "../../engine/engine.service";
import { Calculation, ValidationJsonOutput } from "../../engine/engine.types";
import {
  exportCell,
  resolveCalculations,
  validCalculations,
} from "../calculations/calculation-values";
import { buildCodeIndex } from "./code-index";
import { ExportOptions } from "./response.dto";
import {
  exportLabels,
  resolveListAndEnumValues,
  valueDataTypes,
  valueFieldsInDesignOrder,
} from "./value-labels";

/** One export column after the metadata ones: a schema field or a calculation. */
export interface ExportColumn {
  /** `Q1.value`, or the calculation's code. */
  code: string;
  /** The header: the code, or with text headers the label. */
  header: string;
}

/** What a response needs to fill its answer and calculation cells. */
export interface ExportTableRow {
  values: Record<string, unknown>;
  submitDate: string | null;
  computations: Record<string, unknown> | null;
}

/**
 * The answer and calculation columns of an export, and the cells of a response
 * under them. The value type decides the columns and cells: DB values export
 * every schema column raw, text values export only the `.value` columns (in
 * design order) resolved to labels. The header type independently picks code
 * headers (`Q1.value`) or label headers. Calculations follow the answers;
 * incomplete responses get empty calculation cells.
 */
export function exportTable(
  engine: EngineService,
  output: ValidationJsonOutput,
  calculations: Calculation[],
  options: Pick<ExportOptions, "textValues" | "textHeaders">,
): { columns: ExportColumn[]; cells: (row: ExportTableRow) => unknown[] } {
  const schema = output.schema;
  const fields = options.textValues
    ? valueFieldsInDesignOrder(schema, output.componentIndexList)
    : schema;
  const keys = fields.map(
    (f) => `${f.componentCode}.${String(f.columnName).toLowerCase()}`,
  );

  const labels =
    options.textValues || options.textHeaders
      ? exportLabels(engine, output.survey)
      : {};
  const indexList = buildCodeIndex(output.componentIndexList);
  const textHeader = (componentCode: string, columnName: string) => {
    const componentCodes = engine
      .splitToComponentCodes(componentCode)
      .map((_, i, arr) => arr.slice(0, i + 1).join(""));
    const componentLabels = componentCodes
      .map((e) => labels[e])
      .filter((e) => e);
    const header =
      indexList[componentCodes[0]] + " " + componentLabels.join(" - ");
    return columnName === "VALUE"
      ? header
      : `${header} [${columnName.toLowerCase()}]`;
  };

  const dataTypeByCode = valueDataTypes(schema);
  // Per column, not per cell: the split recompiles a regex on every call.
  const questionCodes = options.textValues
    ? fields.map((f) => engine.splitToComponentCodes(f.componentCode)[0])
    : [];
  const cellFor = (values: Record<string, unknown>, i: number) => {
    if (!options.textValues) return values[keys[i]] ?? null;
    return (
      resolveListAndEnumValues(
        values[keys[i]],
        questionCodes[i],
        dataTypeByCode[fields[i].componentCode],
        labels,
      ) ?? ""
    );
  };

  const calcColumns = validCalculations(calculations);
  const columns: ExportColumn[] = [
    ...fields.map((f, i) => ({
      code: keys[i],
      header: options.textHeaders
        ? textHeader(f.componentCode, String(f.columnName))
        : keys[i],
    })),
    ...calcColumns.map((c) => ({ code: c.code, header: c.label })),
  ];

  const cells = (row: ExportTableRow) => [
    ...fields.map((_, i) => cellFor(row.values, i)),
    ...(row.submitDate == null
      ? calcColumns.map(() => "")
      : resolveCalculations(calculations, row.computations).map(exportCell)),
  ];
  return { columns, cells };
}
