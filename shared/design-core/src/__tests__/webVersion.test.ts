// @ts-nocheck — mirrors the loose JS-origin state shape used across mutations.
import { describe, it, expect } from "vitest";
import { buildDesignState } from "../state/mutations";
import { WEB_VERSION, migrateDesign } from "../webVersion";
import sample from "./fixtures/sample-survey.json";

const load = () =>
  buildDesignState(
    {},
    { designerInput: { state: structuredClone(sample), componentIndexList: [] } },
  );

describe("migrateDesign", () => {
  // Concurrent loads can migrate a design that another load already migrated.
  it("is idempotent from every older web version", () => {
    for (let from = 1; from < WEB_VERSION; from++) {
      const state = load();
      migrateDesign(state, from);
      const once = structuredClone(state);
      migrateDesign(state, from);
      expect(state, `from web version ${from}`).toEqual(once);
    }
  });
});
