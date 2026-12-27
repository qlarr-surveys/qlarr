// @ts-nocheck — mirrors the loose JS-origin state shape used across mutations.
import { describe, it, expect } from "vitest";
import { addComponent, buildDesignState } from "../state/mutations";
import sample from "./fixtures/sample-survey.json";

const emailRule = () => {
  const state = buildDesignState(
    {},
    {
      designerInput: { state: structuredClone(sample), componentIndexList: [] },
      versionDto: { surveyId: "S1", version: 1, subVersion: 1 },
    },
  );
  const before = Object.keys(state);
  addComponent(state, { type: "question", questionType: "email" });
  const code = Object.keys(state).find(
    (key) => !before.includes(key) && state[key]?.type === "email",
  );
  const { text } = state[code].instructionList.find(
    (instruction) => instruction.code === "validation_pattern_email",
  );
  const QlarrScripts = {
    isVoid: (value) => value === undefined || value === null || value.length === 0,
  };
  return (value) =>
    new Function("QlarrScripts", code, `return ${text}`)(QlarrScripts, { value });
};

describe("email validation", () => {
  it.each([undefined, null, ""])("accepts an empty answer (%j)", (value) => {
    expect(emailRule()(value)).toBe(true);
  });

  it("accepts an email address", () => {
    expect(emailRule()("name@example.com")).toBe(true);
  });

  it.each(["abc", "name@", "@example.com"])("rejects %j", (value) => {
    expect(emailRule()(value)).toBe(false);
  });
});
